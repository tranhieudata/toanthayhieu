// KaTeX draws every formula twice (hidden MathML and visible HTML), so a plain copy gives
// repeated, broken characters. Put the original $LaTeX$ on the clipboard instead.
const FORMULA = '.katex-display, .katex, [data-math], .ql-formula[data-value]';
const BLOCKS = new Set('P DIV LI TR H1 H2 H3 H4 H5 H6 UL OL TABLE BLOCKQUOTE PRE SECTION ARTICLE HEADER FOOTER DL DT DD FIGURE'.split(' '));

export function texOf(node) {
  const tex = node.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? node.getAttribute('data-value') ?? node.getAttribute('data-math');
  if (!tex?.trim()) return null;
  const mark = node.matches('.katex-display, .math-block') || node.querySelector('.katex-display') ? '$$' : '$';
  return `${mark}${tex.trim()}${mark}`;
}

/** Replaces formulas inside a detached fragment; returns how many were found. */
export function replaceFormulas(root) {
  let count = 0;
  for (const node of [...root.querySelectorAll(FORMULA)]) {
    if (!root.contains(node)) continue; // already replaced together with its wrapper
    const tex = texOf(node);
    if (!tex) continue;
    count += 1;
    // Keep the editor's own wrapper so that pasting into the lesson editor still gives a formula.
    if (node.matches('.ql-formula')) node.textContent = tex; else node.replaceWith(node.ownerDocument.createTextNode(tex));
  }
  return count;
}

/** Text of a fragment with one line per block, the way a page reads. */
export function plainText(root) {
  let out = '';
  const line = () => { if (out && !out.endsWith('\n')) out = `${out.replace(/[ \t]+$/, '')}\n`; };
  const walk = node => {
    if (node.nodeType === 3) { const t = node.nodeValue.replace(/[\u200b\ufeff]/g, '').replace(/[ \t\r\n\u00a0]+/g, ' '); out += /[\s]$/.test(out) || !out ? t.replace(/^ /, '') : t; return; }
    if (node.nodeType !== 1 && node.nodeType !== 11) return;
    if (/^(?:SCRIPT|STYLE|BUTTON|NOSCRIPT|TEMPLATE)$/.test(node.nodeName)) return;
    if (node.nodeName === 'BR') { out = `${out.replace(/[ \t]+$/, '')}\n`; return; }
    const block = BLOCKS.has(node.nodeName);
    if (block) line();
    node.childNodes.forEach(walk);
    if (/^T[DH]$/.test(node.nodeName) && node.nextElementSibling) out += '\t';
    if (block) line();
  };
  walk(root);
  return out.trim();
}

export const needsTexPaste = (html, text) => /application\/x-tex|class="[^"]*\bkatex\b|data-math=/.test(html) && !/\$[^$]+\$|\\\(/.test(text);
export function htmlToTex(html) {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  return replaceFormulas(body) ? plainText(body) : '';
}

const elementOf = node => node?.nodeType === 1 ? node : node?.parentElement;

function onCopy(event) {
  const selection = window.getSelection();
  if (event.defaultPrevented || !selection || selection.isCollapsed || !selection.rangeCount || !event.clipboardData) return;
  if (elementOf(event.target)?.closest?.('input, textarea, [contenteditable="true"]')) return;
  const range = selection.getRangeAt(0).cloneRange();
  // A selection that starts or ends inside a formula takes the whole formula.
  const outer = node => { const el = elementOf(node)?.closest('.katex, .ql-formula'); return el?.closest('.katex-display, .ql-formula') || el; };
  const first = outer(range.startContainer), last = outer(range.endContainer);
  if (first) range.setStartBefore(first);
  if (last) range.setEndAfter(last);
  const box = document.createElement('div');
  box.append(range.cloneContents());
  if (!replaceFormulas(box)) return;
  event.clipboardData.setData('text/plain', plainText(box));
  event.clipboardData.setData('text/html', box.innerHTML);
  event.preventDefault();
}

export const installTexCopy = () => document.addEventListener('copy', onCopy);
