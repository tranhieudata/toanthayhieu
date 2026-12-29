// The question is made of the blocks from "Câu 4." / "Ví dụ 4." up to the next question, heading or solution.
const QUESTION_START = /^\s*(?:câu(?: hỏi)?|bài(?: tập| toán)?|ví dụ|vd|luyện tập|vận dụng|thực hành|hoạt động)\s*\d+(?:\.\d+)*/i;
const SOLUTION_START = /^\s*(?:lời giải|bài giải|hướng dẫn|giải\s*(?:[:.]|$)|nhận xét|chú ý|ghi nhớ)/i;

export const contentBlocks = page => [...page.querySelectorAll('[data-ink-content] > *')];

// KaTeX prints each formula twice; keep only its TeX source.
export function plainQuestionText(node) {
  const copy = node.cloneNode(true);
  copy.querySelectorAll('.katex').forEach(formula => {
    formula.replaceWith(`$${formula.querySelector('annotation')?.textContent.trim() || formula.textContent}$`);
  });
  copy.querySelectorAll('br, p, li, div').forEach(element => element.after(' '));
  return copy.textContent.normalize('NFC').replace(/\s+/g, ' ').trim();
}

export function questionAround(page, first, last = first) {
  const blocks = contentBlocks(page);
  const indexOf = node => blocks.findIndex(block => block.contains(node));
  let start = indexOf(first), end = indexOf(last);
  if (start < 0) return null;
  // A selection dragged past the end of the text still belongs to its first question.
  if (end < start) end = start;
  const sameContent = index => blocks[index]?.parentElement === blocks[start].parentElement;
  const textOf = index => blocks[index].textContent.normalize('NFC');
  const isStart = index => QUESTION_START.test(textOf(index));
  // A slide wraps each block of the lesson in an element of its own.
  const isHeading = index => /^H[1-6]$/.test(blocks[index].tagName) || (blocks[index].children.length === 1 && /^H[1-6]$/.test(blocks[index].firstElementChild.tagName) && !isStart(index));
  const isSolution = index => SOLUTION_START.test(textOf(index));
  if (isHeading(start)) { if (start === end) return null; while (start < end && isHeading(start)) start += 1; }
  let from = start;
  while (from > 0 && sameContent(from - 1) && !isStart(from) && !isHeading(from - 1) && !isSolution(from)) from -= 1;
  // Without numbered questions, only the chosen blocks are used.
  if (isStart(from)) {
    start = from;
    end = from;
    while (end + 1 < blocks.length && sameContent(end + 1) && !isStart(end + 1) && !isHeading(end + 1) && !isSolution(end + 1)) end += 1;
  }
  const text = blocks.slice(start, end + 1).map(plainQuestionText).filter(Boolean).join(' ');
  if (text.length < 8) return null;
  return { text, label: QUESTION_START.exec(text)?.[0].trim() || 'Câu đã chọn', firstBlock: blocks[start], lastBlock: blocks[end], blockIndex: end };
}
