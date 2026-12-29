import { compile, isDrawable } from '../geometry/compile';
import { draw } from '../geometry/render';

// Draws the figure of a question with the engine of the "Mô phỏng" page, in the browser.
export function geometryOf(question) {
  // The engine knows geometry only; it would take the names in "y = x + 2" for lines.
  if (/đồ thị|hàm số|parabol|hypebol/i.test(question) && !/tam giác|triangle|tứ giác|đường tròn|hình (?:chóp|vuông|thang|bình hành|thoi|chữ nhật|hộp|lăng trụ)/i.test(question)) return null;
  const compiled = compile(question.replace(/&emsp;/g, ' '));
  return isDrawable(compiled) ? compiled : null;
}

const uniqueIds = (markup, prefix) => markup.replace(/id="(g[a-z]+\d+)"/g, `id="${prefix}-$1"`).replace(/url\(#(g[a-z]+\d+)\)/g, `url(#${prefix}-$1)`);
export const geometryMarkup = (scene, view, prefix) => uniqueIds(draw(scene, { ...view, textScale: 1.35 }, 'light'), prefix);

// Size on the page of a figure cut to its own outline.
export function geometrySize([, , width, height], maxWidth) {
  const scale = Math.min(Math.min(340, maxWidth) / width, 300 / height, 0.7);
  return { w: Math.round(width * scale), h: Math.round(height * scale) };
}
