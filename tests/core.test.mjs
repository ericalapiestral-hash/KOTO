import test from 'node:test';
import assert from 'node:assert/strict';
import { ENDPOINT, checkTranslation, detectLanguage, matchingTerms, parseGlossary, resolveDirection, splitText, makePrompt, getModel, translateChunk, translateText } from '../extension/core.mjs';
const opts = { key: 'local-test-key', model: 'test-model', source: 'ja', target: 'ko', style: 'natural' };
const json = (data, status=200) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json'}});
const completion = (content, finish_reason='stop') => json({choices:[{message:{content},finish_reason}]});
test('detect Japanese, Korean and ambiguous Han', () => {
  assert.equal(detectLanguage('マジでそれなｗ'), 'ja');
  assert.equal(detectLanguage('안녕하세요'), 'ko');
  assert.equal(detectLanguage('東京駅'), null);
  assert.equal(detectLanguage('東京駅','ja-JP'), 'ja');
  assert.equal(detectLanguage('Hello'), null);
});
test('explicit direction handles kanji; auto rejects ambiguity', () => {
  assert.deepEqual(resolveDirection('東京駅','ja'), {source:'ja',target:'ko'});
  assert.deepEqual(resolveDirection('좋아','auto'), {source:'ko',target:'ja'});
  assert.throws(()=>resolveDirection('123','auto'),/감지하지/);
});
test('split preserves text, Unicode and limit', () => {
  const text='こんにちは。🙂\n'.repeat(300);
  const parts=splitText(text,100);
  assert.equal(parts.join(''),text);
  assert.ok(parts.every(p=>Array.from(p).length<=100));
  assert.ok(parts.every(p=>!/[\uD800-\uDBFF]$/u.test(p)));
});
test('prompt includes explicit language, context and style', () => {
  const prompt=makePrompt('難しいですね','ja','ko','faithful','予定の話');
  assert.match(prompt,/Japanese into Korean/);
  assert.match(prompt,/予定の話/);
  assert.match(prompt,/Faithful and precise/);
  assert.ok(prompt.endsWith('難しいですね'));
});
test('model lookup uses loopback and local bearer key', async () => {
  const model=await getModel(opts.key,{fetcher:async(url,req)=>{
    assert.equal(url,ENDPOINT+'/v1/models');
    assert.equal(req.headers.Authorization,'Bearer local-test-key');
    assert.equal(req.redirect,'error');
    return json({data:[{id:'test-model'}]});
  }});
  assert.equal(model,'test-model');
});
test('translate request uses user message and keeps edge whitespace', async () => {
  const r=await translateChunk('  こんにちは\n',{...opts,fetcher:async(url,req)=>{
    assert.equal(url,ENDPOINT+'/v1/chat/completions');
    const b=JSON.parse(req.body);
    assert.equal(b.model,'test-model');
    assert.equal(b.messages.length,1);
    assert.equal(b.messages[0].role,'user');
    assert.equal(b.stream,false);
    assert.match(b.messages[0].content,/こんにちは$/);
    return completion('안녕하세요');
  }});
  assert.equal(r,'  안녕하세요\n');
});
test('rejects empty, truncated and unauthorized completions', async () => {
  await assert.rejects(translateChunk('猫',{...opts,fetcher:async()=>completion('')}),/비어/);
  await assert.rejects(translateChunk('猫',{...opts,fetcher:async()=>completion('고양','length')}),/잘렸/);
  await assert.rejects(translateChunk('猫',{...opts,fetcher:async()=>json({},401)}),/연결 키/);
});
test('abort blocks translation request', async () => {
  const c=new AbortController(); c.abort();
  await assert.rejects(translateText('こんにちは',{...opts,signal:c.signal,fetcher:async()=>{throw Error('unexpected fetch')}}),{name:'AbortError'});
});
test('long text reports progress and translates all chunks', async () => {
  const source='こんにちは。'.repeat(200);
  let calls=0,last;
  await translateText(source,{...opts,fetcher:async()=>{calls++;return completion('번역');},onProgress:(a,b)=>{last=[a,b]}});
  assert.ok(calls>1);
  assert.deepEqual(last,[calls,calls]);
});
test('only glossary entries matching the source reach the local prompt', async () => {
  const glossary = parseGlossary('東京 => 도쿄\r\n\r\n大阪 => 오사카');
  assert.throws(() => parseGlossary('東京: 도쿄'), /형식/);
  assert.throws(() => parseGlossary('東京 => '), /형식/);
  assert.deepEqual(matchingTerms('東京駅', glossary), [['東京', '도쿄']]);
  await translateChunk('東京駅', { ...opts, glossary, fetcher: async (_, request) => {
    const prompt = JSON.parse(request.body).messages[0].content;
    assert.match(prompt, /\["東京","도쿄"\]/u);
    assert.doesNotMatch(prompt, /大阪|오사카/u);
    return completion('도쿄역');
  } });
});
test('check flags language, number and glossary differences while accepting localized digits', () => {
  const terms = [['東京', '도쿄']];
  assert.deepEqual(checkTranslation('東京は３,０００円', '도쿄는 3000엔입니다', 'ko', terms), []);
  assert.deepEqual(checkTranslation('東京は３,０００円', 'Tokyo', 'ko', terms), ['번역 언어', '숫자 표기', '사용자 사전']);
  assert.deepEqual(checkTranslation('도쿄', '東京', 'ja'), []);
});
