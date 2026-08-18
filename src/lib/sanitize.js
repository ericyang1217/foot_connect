'use strict';
/**
 * 極小型 HTML 白名單清洗器（後台文章內容用）。
 * 原則：白名單標籤 + 白名單屬性，其餘一律轉義；禁止 script/style/iframe、事件屬性、javascript: 與 data: URL。
 */
const ALLOWED = {
  p: [], br: [], strong: [], em: [], u: [], s: [], blockquote: [], hr: [],
  h2: [], h3: [], h4: [], ul: [], ol: [], li: [], code: [], pre: [], span: [],
  table: [], thead: [], tbody: [], tr: [], th: [], td: [],
  a: ['href', 'title', 'target', 'rel'],
  img: ['src', 'alt', 'title', 'loading'],
  figure: [], figcaption: [],
};
const VOID = new Set(['br', 'hr', 'img']);

const escapeHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function safeUrl(raw, { allowData = false } = {}) {
  const v = String(raw || '').trim();
  if (!v) return null;
  if (/^\s*(javascript|vbscript|file):/i.test(v)) return null;
  if (/^data:/i.test(v) && !allowData) return null;
  if (/[\u0000-\u001f]/.test(v)) return null;
  if (/^(https?:\/\/|\/|#|mailto:|tel:)/i.test(v)) return v;
  return null;
}

function cleanAttrs(tag, attrString) {
  const allowed = ALLOWED[tag];
  if (!allowed || !allowed.length || !attrString) return '';
  const out = [];
  const re = /([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m;
  while ((m = re.exec(attrString))) {
    const name = m[1].toLowerCase();
    let value = m[2] ?? m[3] ?? m[4] ?? '';
    if (name.startsWith('on')) continue;
    if (!allowed.includes(name)) continue;
    if (name === 'href' || name === 'src') {
      const url = safeUrl(value);
      if (!url) continue;
      value = url;
    }
    if (name === 'target') value = '_blank';
    out.push(`${name}="${escapeHtml(value)}"`);
  }
  if (tag === 'a' && out.some((a) => a.startsWith('target='))) out.push('rel="noopener noreferrer nofollow"');
  return out.length ? ' ' + out.join(' ') : '';
}

function sanitizeHtml(input) {
  let html = String(input || '');
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/<\/?(script|style|iframe|object|embed|form|input|button|link|meta|base|svg|math)\b[\s\S]*?>/gi, '');
  html = html.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s[^<>]*)?)\/?>/g, (full, slash, rawTag, attrs) => {
    const tag = rawTag.toLowerCase();
    if (!Object.hasOwn(ALLOWED, tag)) return '';
    if (slash) return VOID.has(tag) ? '' : `</${tag}>`;
    return `<${tag}${cleanAttrs(tag, attrs)}${VOID.has(tag) ? ' />' : '>'}`;
  });
  return html.replace(/<(?![a-zA-Z/])/g, '&lt;');
}

/** 純文字欄位：移除所有標籤與控制字元 */
const plain = (input, max = 500) => String(input ?? '')
  .replace(/<[^>]*>/g, '')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .trim()
  .slice(0, max);

module.exports = { sanitizeHtml, plain, escapeHtml, safeUrl };
