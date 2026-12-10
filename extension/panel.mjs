import { checkTranslation, getModel, matchingTerms, parseGlossary, resolveDirection, translateText } from './core.mjs';
const $ = id => document.getElementById(id);
const controls = ['connect', 'key', 'direction', 'style', 'page', 'selection', 'restore', 'translate', 'display', 'watch', 'glossary', 'save-glossary'];
let current = null;
const cache = new Map(); // session only; no translation history on disk.
let lastModel = '';
let lastKey = '';
let glossary = [];
let lastTranslation = null;
function status(message, error = false) { $('status').textContent = message; $('status').classList.toggle('error', error); }
function engineState(model, error = false) {
  $('dot').className = 'dot' + (model ? ' ready' : error ? ' error' : '');
  $('engine').textContent = model ? `연결됨 · ${model}` : error ? '연결 실패' : '로컬 엔진 연결 대기';
}
function busy(on) {
  for (const id of controls) $(id).disabled = on;
  $('review').disabled = on || !lastTranslation;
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
    if (lastModel !== model || lastKey !== key) cache.clear();
    lastKey = key;
    lastModel = model; engineState(model);
    await chrome.storage.local.set({ key, direction: $('direction').value, style: $('style').value });
    return { key, model, signal, style: $('style').value, glossary };
  } catch (e) { engineState(null, true); throw e; }
}
async function activeDocument() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('현재 탭을 찾을 수 없습니다.');
  if (tab.url && /^(?:chrome:|chrome-extension:|edge:|about:|devtools:|https:\/\/(?:chromewebstore\.google\.com\/|chrome\.google\.com\/webstore\b))/i.test(tab.url)) {
    throw new Error('Chrome 설정, 확장 관리 화면 및 Chrome 웹 스토어에서는 페이지 번역을 사용할 수 없습니다. 일반 웹사이트에서 시도해 주세요.');
  }
  try {
    const result = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['page.js'] });
    const documentId = result[0]?.documentId;
    if (!documentId) throw new Error('문서 ID 없음');
    return { tabId: tab.id, documentIds: [documentId] };
  } catch (error) {
    if (/cannot access|permission|gallery/i.test(error.message)) {
      throw new Error('현재 탭의 접근 권한이 없습니다. 번역할 웹페이지를 연 다음, 주소창 오른쪽의 KOTO 확장 프로그램 아이콘을 클릭해 주세요.');
    }
    throw new Error('현재 탭에 번역 기능을 불러오지 못했습니다. 페이지를 새로고침한 뒤 KOTO 아이콘을 클릭해 다시 시도해 주세요.');
  }
}
async function pageCall(target, method, args = []) {
  const r = await chrome.scripting.executeScript({ target, func: (name, values) => globalThis.__kotoPage[name](...values), args: [method, args] });
  return r[0]?.result;
}
async function translateCached(text, options) {
  if (text.length > 2500) return translateText(text, options);
  const cacheKey = JSON.stringify([options.model, options.source, options.target, options.style, options.context || '', text]);
  if (cache.has(cacheKey)) {
    const result = cache.get(cacheKey);
    cache.delete(cacheKey);
    cache.set(cacheKey, result);
    options.onProgress?.(1, 1);
    return result;
  }
  const result = await translateText(text, options);
  if (result.length <= 2500) {
    if (cache.size >= 300) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, result);
  }
  return result;
}
async function manual(signal, hint = '') {
  const text = $('source').value;
  if (!text.trim()) throw new Error('번역할 문장을 입력해 주세요.');
  const direction = resolveDirection(text, $('direction').value, hint);
  status('로컬 모델 연결 확인 중…'); const opts = await connect(signal);
  resetReview();
  $('result').value = ''; $('copy').disabled = true;
  status('번역 중…');
  $('result').value = await translateCached(text, { ...opts, ...direction, onProgress: progress });
  if ($('source').value === text) lastTranslation = { text: $('result').value, ...direction };
  $('copy').disabled = !$('result').value;
  const checks = checkTranslation(text, $('result').value, direction.target, matchingTerms(text, opts.glossary));
  status(checks.length ? `번역 완료 · 확인 필요: ${checks.join(', ')}` : '번역 완료');
}
function resetReview() {
  lastTranslation = null;
  $('review').disabled = true;
  $('review-result').textContent = '';
  $('review-result').hidden = true;
}
$('source').addEventListener('input', resetReview);
$('review').onclick = () => run(async signal => {
  const previous = lastTranslation;
  if (!previous) return;
  status('번역을 원문 언어로 다시 번역 중…');
  const opts = await connect(signal);
  const result = await translateCached(previous.text, { ...opts, source: previous.target, target: previous.source, onProgress: progress });
  if (lastTranslation !== previous) { status('원문이 변경되었습니다. 다시 번역해 주세요.'); return; }
  $('review-result').textContent = result;
  $('review-result').hidden = false;
  status('되번역과 원문을 비교해 보세요.');
});
$('connect').onclick = () => run(async signal => { status('엔진 확인 중…'); await connect(signal); status('연결 완료. 번역을 시작할 수 있습니다.'); });
$('translate').onclick = () => run(manual);
$('selection').onclick = () => run(async signal => {
  const target = await activeDocument(); const value = await pageCall(target, 'selection');
  if (!value?.text.trim()) throw new Error('웹페이지에서 번역할 문장을 먼저 드래그해 주세요.');
  if (value.text.length > 12000) throw new Error('선택한 문장이 너무 깁니다. 12,000자 이내로 선택해 주세요.');
  $('source').value = value.text; await manual(signal, value.hint);
});
async function translatePage(target, opts, mode, stillViewing) {
  let done = 0, applied = 0, skipped = 0, warnings = 0;
  let total;
  while (total === undefined || done < total) {
    opts.signal.throwIfAborted();
    const batch = await pageCall(target, 'collect', [mode, Math.min(80, (total ?? Infinity) - done)]);
    total ??= batch.remaining;
    if (!batch.items.length) break;
    for (const item of batch.items) {
      opts.signal.throwIfAborted();
      if (stillViewing && !await stillViewing()) return null;
      status(`페이지 번역 중 · ${done + 1}/${total}`);
      const direction = resolveDirection(item.text, mode, batch.hint);
      const result = await translateCached(item.text, { ...opts, ...direction, context: item.context });
      opts.signal.throwIfAborted();
      if (await pageCall(target, 'apply', [item.id, item.text, result])) {
        applied++;
        if (checkTranslation(item.text, result, direction.target, matchingTerms(item.text, opts.glossary)).length) warnings++;
      } else skipped++;
      progress(++done, total);
    }
  }
  return `${applied}개 번역 완료${warnings ? ` · 확인 필요 ${warnings}개` : ''}${skipped ? ` · ${skipped}개 건너뜀` : ''}`;
}
$('page').onclick = () => run(async signal => {
  const target = await activeDocument();
  const opts = await connect(signal);
  const mode = $('direction').value;
  const watch = $('watch').checked;
  await pageCall(target, 'setDisplay', [$('display').value]);
  const stillViewing = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.id === target.tabId;
  };
  let revision = watch ? await pageCall(target, 'watchChanges') : 0;
  try {
    let message = await translatePage(target, opts, mode, watch ? stillViewing : null);
    if (!watch) { status(message); return; }
    if (message !== null) status(`${message} · 새 게시글 대기 중`);
    while (message !== null) {
      signal.throwIfAborted();
      await new Promise(resolve => setTimeout(resolve, 800));
      signal.throwIfAborted();
      if (!await stillViewing()) break;
      const next = await pageCall(target, 'watchChanges');
      if (next === revision) continue;
      revision = next;
      message = await translatePage(target, opts, mode, stillViewing);
      if (message !== null) status(`${message} · 새 게시글 대기 중`);
    }
    status('다른 탭으로 이동해 자동 번역을 중지했습니다.');
  } finally {
    if (watch) await pageCall(target, 'stopWatching').catch(() => {});
  }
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
$('save-glossary').onclick = () => run(async () => {
  const input = $('glossary').value;
  const entries = parseGlossary(input);
  await chrome.storage.local.set({ glossary: input });
  glossary = entries;
  cache.clear();
  status(`사전 ${entries.length}개 저장 완료`);
});
$('display').onchange = () => run(async () => {
  await chrome.storage.local.set({ display: $('display').value });
  const target = await activeDocument();
  await pageCall(target, 'setDisplay', [$('display').value]);
});
for (const id of ['direction', 'style']) $(id).onchange = () => chrome.storage.local.set({ [id]: $(id).value });
const saved = await chrome.storage.local.get(['key', 'direction', 'style', 'display', 'glossary']);
$('key').value = saved.key || ''; $('direction').value = saved.direction || 'auto'; $('style').value = saved.style || 'natural';
$('display').value = saved.display === 'both' ? 'both' : 'translation';
$('glossary').value = typeof saved.glossary === 'string' ? saved.glossary : '';
try { glossary = parseGlossary($('glossary').value); } catch { status('저장된 사전 형식을 확인해 주세요.', true); }
status('로컬 엔진을 실행하고 연결해 주세요.');
if (saved.key) run(async signal => { await connect(signal); status('연결 완료'); });
