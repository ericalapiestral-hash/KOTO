import { getModel, resolveDirection, translateText } from './core.mjs';
const $ = id => document.getElementById(id);
const controls = ['connect', 'key', 'direction', 'style', 'page', 'selection', 'restore', 'translate'];
let current = null;
const cache = new Map(); // session only; no translation history on disk.
let lastModel = '';
function status(message, error = false) { $('status').textContent = message; $('status').classList.toggle('error', error); }
function engineState(model, error = false) {
  $('dot').className = 'dot' + (model ? ' ready' : error ? ' error' : '');
  $('engine').textContent = model ? `연결됨 · ${model}` : error ? '연결 실패' : '로컬 엔진 연결 대기';
}
function busy(on) {
  for (const id of controls) $(id).disabled = on;
  $('cancel').hidden = !on; $('progress').hidden = !on;
  if (on) { $('progress').max = 1; $('progress').value = 0; }
}
function progress(done, total) { $('progress').max = Math.max(total, 1); $('progress').value = done; }
async function run(fn) {
  if (current) return;
  const controller = new AbortController(); current = controller; busy(true);
  try { await fn(controller.signal); }
  catch (e) { status(controller.signal.aborted ? '번역을 중지했습니다. 적용된 결과는 원문 복원으로 되돌릴 수 있습니다.' : e.message || String(e), !controller.signal.aborted); }
  finally { current = null; busy(false); }
}
async function connect(signal) {
  try {
    const key = $('key').value.trim();
    const model = await getModel(key, { signal });
    if (lastModel !== model) cache.clear();
    lastModel = model; engineState(model);
    await chrome.storage.local.set({ key, direction: $('direction').value, style: $('style').value });
    return { key, model, signal, style: $('style').value };
  } catch (e) { engineState(null, true); throw e; }
}
async function activeDocument() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('현재 탭을 찾을 수 없습니다.');
  try {
    const result = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['page.js'] });
    const documentId = result[0]?.documentId;
    if (!documentId) throw new Error('문서 ID 없음');
    return { tabId: tab.id, documentIds: [documentId] };
  } catch { throw new Error('현재 페이지에 접근할 수 없습니다. 일반 웹사이트에서 KOTO 아이콘을 다시 클릭해 주세요.'); }
}
async function pageCall(target, method, args = []) {
  const r = await chrome.scripting.executeScript({ target, func: (name, values) => globalThis.__kotoPage[name](...values), args: [method, args] });
  return r[0]?.result;
}
async function translateCached(text, options) {
  const cacheKey = JSON.stringify([options.model, options.source, options.target, options.style, options.context || '', text]);
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const result = await translateText(text, options);
  if (cache.size >= 300) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, result);
  return result;
}
async function manual(signal, hint = '') {
  const text = $('source').value;
  if (!text.trim()) throw new Error('번역할 문장을 입력해 주세요.');
  const direction = resolveDirection(text, $('direction').value, hint);
  status('로컬 모델 연결 확인 중…'); const opts = await connect(signal);
  $('result').value = ''; $('copy').disabled = true;
  status('번역 중…');
  $('result').value = await translateCached(text, { ...opts, ...direction, onProgress: progress });
  $('copy').disabled = !$('result').value; status('번역 완료');
}
$('connect').onclick = () => run(async signal => { status('엔진 확인 중…'); await connect(signal); status('연결 완료. 번역을 시작할 수 있습니다.'); });
$('translate').onclick = () => run(manual);
$('selection').onclick = () => run(async signal => {
  const target = await activeDocument(); const value = await pageCall(target, 'selection');
  if (!value?.text.trim()) throw new Error('웹페이지에서 번역할 문장을 먼저 드래그해 주세요.');
  if (value.text.length > 12000) throw new Error('선택한 문장이 너무 깁니다. 12,000자 이내로 선택해 주세요.');
  $('source').value = value.text; await manual(signal, value.hint);
});
$('page').onclick = () => run(async signal => {
  const target = await activeDocument(); const opts = await connect(signal);
  const mode = $('direction').value;
  const batch = await pageCall(target, 'collect', [mode, 80]);
  if (!batch.items.length) { status('번역할 새 문장이 없습니다. 언어 방향을 확인해 주세요.'); return; }
  let done = 0, applied = 0, skipped = 0;
  for (const item of batch.items) {
    if (signal.aborted) throw new DOMException('취소됨', 'AbortError');
    status(`페이지 번역 중 · ${done + 1}/${batch.items.length}`);
    let direction;
    try { direction = resolveDirection(item.text, mode, batch.hint); }
    catch { skipped++; progress(++done, batch.items.length); continue; }
    const result = await translateCached(item.text, { ...opts, ...direction, context: item.context });
    if (signal.aborted) throw new DOMException('취소됨', 'AbortError');
    if (await pageCall(target, 'apply', [item.id, item.text, result])) applied++; else skipped++;
    progress(++done, batch.items.length);
  }
  const rest = Math.max(0, batch.remaining - done);
  status(`${applied}개 번역 완료${skipped ? ` · ${skipped}개 건너뜀` : ''}${rest ? ` · 약 ${rest}개 남음. 다시 눌러 계속하세요.` : ''}`);
});
$('restore').onclick = () => run(async () => {
  const target = await activeDocument(); const r = await pageCall(target, 'restore');
  status(`원문 ${r.restored}개 복원${r.changed ? ` · 사이트가 바꾼 ${r.changed}개는 유지` : ''}`);
});
$('cancel').onclick = () => current?.abort();
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('result').value); status('번역 결과를 복사했습니다.'); }
  catch { $('result').focus(); $('result').select(); status('자동 복사 실패. Ctrl+C로 복사해 주세요.'); }
};
for (const id of ['direction', 'style']) $(id).onchange = () => chrome.storage.local.set({ [id]: $(id).value });
const saved = await chrome.storage.local.get(['key', 'direction', 'style']);
$('key').value = saved.key || ''; $('direction').value = saved.direction || 'auto'; $('style').value = saved.style || 'natural';
status('로컬 엔진을 실행하고 연결해 주세요.');
if (saved.key) run(async signal => { await connect(signal); status('연결 완료'); });
