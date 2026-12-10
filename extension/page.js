// Runs only in Chrome's isolated world, after an explicit user action.
(() => {
  if (globalThis.__kotoPage) return;
  const entries = new Map();
  const lookup = new WeakMap();
  let serial = 0;
  const skip = 'script,style,noscript,template,textarea,input,select,option,pre,code,kbd,samp,svg,math,[contenteditable]:not([contenteditable="false"]),[translate="no"],.notranslate,[aria-hidden="true"],[hidden]';
  const sourceMatches = (text, direction, hint) => {
    const ko = (text.match(/\p{Script=Hangul}/gu) || []).length;
    const ja = (text.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu) || []).length;
    if (direction === 'ko') return ko > 0 && ko >= ja;
    if (direction === 'ja') return ja > ko || (!ja && !ko && /\p{Script=Han}/u.test(text));
    return !!(ko || ja || (/^ja(?:-|$)/i.test(hint) && /\p{Script=Han}/u.test(text)));
  };
  function original(node) {
    const e = entries.get(lookup.get(node));
    return e && e.applied && node.nodeValue === e.rendered ? e.original : node.nodeValue;
  }
  function isVisibleText(node) {
    const parent = node.parentElement;
    if (!parent || parent.closest(skip) || parent.closest('[inert]')) return false;
    const style = getComputedStyle(parent);
    if (style.visibility !== 'visible' || style.display === 'none') return false;
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getClientRects().length > 0;
  }
  function nearby(node) {
    const block = node.parentElement.closest('p,li,td,th,h1,h2,h3,h4,blockquote,figcaption,div,section,article') || node.parentElement;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let n, before = '', after = '', seen = false, steps = 0;
    while ((n = walker.nextNode()) && steps++ < 300) {
      if (n === node) { seen = true; continue; }
      if (!isVisibleText(n)) continue;
      if (!seen) before = (before + original(n)).slice(-150);
      else { after += original(n); if (after.length >= 150) break; }
    }
    return [before.trim(), after.slice(0, 150).trim()].filter(Boolean).join('\n');
  }
  function collect(direction, limit = 80) {
    if (!document.body) return { items: [], remaining: 0, hint: '' };
    const hint = document.documentElement.lang || '';
    for (const [id, e] of entries) {
      if (!e.node.isConnected || (e.applied && e.node.nodeValue !== e.rendered)) {
        entries.delete(id); lookup.delete(e.node);
      }
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n, remaining = 0;
    const items = [];
    while ((n = walker.nextNode())) {
      const text = n.nodeValue;
      const existing = entries.get(lookup.get(n));
      if (existing?.applied || !text.trim() || !sourceMatches(text, direction, hint) || !isVisibleText(n)) continue;
      remaining++;
      if (items.length >= limit) continue;
      const id = existing ? lookup.get(n) : ++serial;
      entries.set(id, { node: n, original: text, applied: false, rendered: null });
      lookup.set(n, id);
      items.push({ id, text, context: nearby(n) });
    }
    return { items, remaining, hint };
  }
  function apply(id, expected, translated) {
    const e = entries.get(id);
    if (!e || e.applied || !e.node.isConnected || e.original !== expected || e.node.nodeValue !== expected || typeof translated !== 'string') return false;
    e.node.nodeValue = translated;
    e.rendered = translated; e.applied = true;
    return true;
  }
  function restore() {
    let restored = 0, changed = 0;
    for (const [id, e] of entries) {
      if (e.applied && e.node.isConnected) {
        if (e.node.nodeValue === e.rendered) { e.node.nodeValue = e.original; restored++; }
        else changed++;
      }
      lookup.delete(e.node); entries.delete(id);
    }
    return { restored, changed };
  }
  globalThis.__kotoPage = {
    collect, apply, restore,
    selection: () => ({ text: window.getSelection()?.toString() || '', hint: document.documentElement.lang || '' })
  };
})();
