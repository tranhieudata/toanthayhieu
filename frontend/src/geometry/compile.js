import { buildFigure } from './build';
import { bestView, prepare, svgDocument } from './render';

export function compile(text) {
  try {
    const figure = buildFigure(text);
    return { figure, scene: prepare(figure), home: bestView(figure) };
  } catch (error) {
    console.error(error);
    return { failed: true, figure: { points: [], lines: [], planes: [], steps: [], warnings: ['Không dựng được hình từ nội dung này. Hãy thử viết lại ngắn gọn hơn.'] } };
  }
}
export const isDrawable = ({ scene, figure }) => Boolean(scene) && figure.points.length + figure.lines.length + figure.planes.length > 0;

/** PNG of the figure without its empty margins; `width` suits the size of a page of text. */
export async function figureImage(scene, view) {
  const SCALE = 2.5, url = URL.createObjectURL(new Blob([svgDocument(scene, view)], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('Trình duyệt không tạo được ảnh từ hình vẽ.')); image.src = url; });
    const full = Object.assign(document.createElement('canvas'), { width: 800 * SCALE, height: 600 * SCALE });
    const pen = full.getContext('2d', { willReadFrequently: true });
    pen.drawImage(image, 0, 0, full.width, full.height);
    const { data } = pen.getImageData(0, 0, full.width, full.height);
    let x0 = full.width, y0 = full.height, x1 = 0, y1 = 0;
    for (let y = 0, i = 0; y < full.height; y++) for (let x = 0; x < full.width; x++, i += 4) {
      if (data[i] > 250 && data[i + 1] > 250 && data[i + 2] > 250) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < x0) throw new Error('Hình vẽ đang trống.');
    const pad = 10 * SCALE; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
    const w = Math.min(full.width, x1 + pad) - x0, h = Math.min(full.height, y1 + pad) - y0;
    const cut = Object.assign(document.createElement('canvas'), { width: w, height: h });
    cut.getContext('2d').drawImage(full, x0, y0, w, h, 0, 0, w, h);
    const blob = await new Promise(resolve => cut.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Trình duyệt không tạo được ảnh từ hình vẽ.');
    return { file: new File([blob], 'hinh-hoc.png', { type: 'image/png' }), width: String(Math.round(w / SCALE * 0.5)) };
  } finally { URL.revokeObjectURL(url); }
}
