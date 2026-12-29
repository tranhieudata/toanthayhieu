import { getStroke } from 'perfect-freehand';

// Everything written on a print page is a list of immutable items in page coordinates:
// stroke { points: [[x, y, pressure]] }, shape { x1, y1, x2, y2 } and figure { x, y, w, h, data }.
export const PEN_SIZES = [2, 3.5, 6];
export const HIGHLIGHTER_SCALE = 6;

let lastId = 0;
export const newId = () => `${Date.now().toString(36)}${(lastId += 1).toString(36)}`;

const round = value => Math.round(value * 10) / 10;
const distance = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

export function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0;
  return distance(px, py, ax + t * dx, ay + t * dy);
}

// Filled outline of a pen stroke; its width follows the pressure of the pencil.
export function strokePath({ tool, size, points, pressure }) {
  if (tool === 'highlighter') {
    if (points.length === 1) return `M${points[0][0]} ${points[0][1]}h0.1`;
    let path = `M${points[0][0]} ${points[0][1]}`;
    for (let i = 1; i < points.length - 1; i += 1) {
      path += `Q${points[i][0]} ${points[i][1]} ${round((points[i][0] + points[i + 1][0]) / 2)} ${round((points[i][1] + points[i + 1][1]) / 2)}`;
    }
    return `${path}L${points.at(-1)[0]} ${points.at(-1)[1]}`;
  }
  const outline = getStroke(points, {
    size: size * (pressure ? 1.5 : 1.15), thinning: pressure ? 0.6 : 0.25, smoothing: 0.5, streamline: 0.35, simulatePressure: !pressure, last: true,
  });
  if (outline.length < 3) return '';
  let path = `M${round(outline[0][0])} ${round(outline[0][1])}Q`;
  outline.forEach(([x, y], index) => {
    const [nextX, nextY] = outline[(index + 1) % outline.length];
    path += `${round(x)} ${round(y)} ${round((x + nextX) / 2)} ${round((y + nextY) / 2)} `;
  });
  return `${path}Z`;
}

function arrowHead(x1, y1, x2, y2, size) {
  const angle = Math.atan2(y2 - y1, x2 - x1), length = 7 + size * 2;
  return [-0.45, 0.45].map(turn => `M${round(x2)} ${round(y2)}L${round(x2 - length * Math.cos(angle + turn))} ${round(y2 - length * Math.sin(angle + turn))}`).join('');
}

export function shapePath({ shape, x1, y1, x2, y2, size }) {
  const line = `M${round(x1)} ${round(y1)}L${round(x2)} ${round(y2)}`;
  const [left, right, top, bottom] = [Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2), Math.max(y1, y2)].map(round);
  const [cx, cy] = [round((x1 + x2) / 2), round((y1 + y2) / 2)];
  if (shape === 'arrow') return line + arrowHead(x1, y1, x2, y2, size);
  if (shape === 'rectangle') return `M${left} ${top}H${right}V${bottom}H${left}Z`;
  if (shape === 'triangle') return `M${cx} ${top}L${right} ${bottom}H${left}Z`;
  if (shape === 'ellipse') {
    const [rx, ry] = [round((right - left) / 2), round((bottom - top) / 2)];
    return `M${left} ${cy}a${rx} ${ry} 0 1 0 ${round(rx * 2)} 0a${rx} ${ry} 0 1 0 ${-round(rx * 2)} 0Z`;
  }
  if (shape === 'axes') {
    return `M${left} ${cy}H${right}M${cx} ${bottom}V${top}${arrowHead(left, cy, right, cy, size)}${arrowHead(cx, bottom, cx, top, size)}`;
  }
  return line;
}

export function itemBounds(item) {
  if (item.type === 'figure') return { x: item.x, y: item.y, w: item.w, h: item.h };
  const points = item.type === 'stroke' ? item.points : [[item.x1, item.y1], [item.x2, item.y2]];
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export function boundsOf(items) {
  if (!items.length) return null;
  const boxes = items.map(itemBounds);
  const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
  return { x, y, w: Math.max(...boxes.map(box => box.x + box.w)) - x, h: Math.max(...boxes.map(box => box.y + box.h)) - y };
}

function transform(item, place, scale) {
  if (item.type === 'figure') { const [x, y] = place(item.x, item.y); return { ...item, x, y, w: item.w * scale, h: item.h * scale }; }
  if (item.type === 'stroke') return { ...item, points: item.points.map(([x, y, pressure]) => [...place(x, y), pressure]) };
  const [x1, y1] = place(item.x1, item.y1), [x2, y2] = place(item.x2, item.y2);
  return { ...item, x1, y1, x2, y2 };
}
export const moveItem = (item, dx, dy) => transform(item, (x, y) => [round(x + dx), round(y + dy)], 1);
export const scaleItem = (item, originX, originY, scale) => transform(item, (x, y) => [round(originX + (x - originX) * scale), round(originY + (y - originY) * scale)], scale);

// Straight pieces that make up a shape, used to touch it with the eraser or lasso.
function shapeSegments({ shape, x1, y1, x2, y2 }) {
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  const loop = points => points.map((point, index) => [...point, ...points[(index + 1) % points.length]]);
  if (shape === 'rectangle') return loop([[x1, y1], [x2, y1], [x2, y2], [x1, y2]]);
  if (shape === 'triangle') return loop([[cx, Math.min(y1, y2)], [x2, Math.max(y1, y2)], [x1, Math.max(y1, y2)]]);
  if (shape === 'axes') return [[x1, cy, x2, cy], [cx, y1, cx, y2]];
  if (shape === 'ellipse') return loop(Array.from({ length: 24 }, (_, i) => [cx + (x2 - x1) / 2 * Math.cos(i * Math.PI / 12), cy + (y2 - y1) / 2 * Math.sin(i * Math.PI / 12)]));
  return [[x1, y1, x2, y2]];
}

export function hitItem(item, x, y, radius) {
  if (item.type === 'figure') return x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h;
  const reach = radius + item.size * (item.tool === 'highlighter' ? HIGHLIGHTER_SCALE : 1) / 2;
  if (item.type === 'shape') return shapeSegments(item).some(segment => distanceToSegment(x, y, ...segment) <= reach);
  const { points } = item;
  if (points.length === 1) return distance(x, y, points[0][0], points[0][1]) <= reach;
  for (let i = 1; i < points.length; i += 1) {
    if (distanceToSegment(x, y, points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]) <= reach) return true;
  }
  return false;
}

// Adds points along long gaps so that a small eraser can cut between two samples.
function densify(points, gap) {
  const result = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const [ax, ay, ap] = points[i - 1], [bx, by, bp] = points[i];
    const steps = Math.ceil(distance(ax, ay, bx, by) / gap);
    for (let step = 1; step < steps; step += 1) {
      const t = step / steps;
      result.push([round(ax + (bx - ax) * t), round(ay + (by - ay) * t), ap + (bp - ap) * t]);
    }
    result.push(points[i]);
  }
  return result;
}

// Figures are never erased, only deleted from their own menu. Returns the same array when nothing was touched.
export function eraseAt(items, x, y, radius, wholeStroke) {
  let changed = false;
  const result = items.flatMap(item => {
    if (item.type === 'figure' || !hitItem(item, x, y, radius)) return [item];
    changed = true;
    if (wholeStroke || item.type === 'shape') return [];
    const pieces = [[]];
    for (const point of densify(item.points, Math.max(2, radius / 2))) {
      if (distance(x, y, point[0], point[1]) <= radius) { if (pieces.at(-1).length) pieces.push([]); } else pieces.at(-1).push(point);
    }
    return pieces.filter(points => points.length > 1).map(points => ({ ...item, id: newId(), points }));
  });
  return changed ? result : items;
}

function inPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function itemsInLasso(items, polygon) {
  return items.filter(item => {
    if (item.type !== 'stroke') { const box = itemBounds(item); return inPolygon(box.x + box.w / 2, box.y + box.h / 2, polygon); }
    return item.points.filter(([x, y]) => inPolygon(x, y, polygon)).length >= item.points.length / 2;
  });
}

// Holding the pen still turns a rough line or loop into a clean one.
export function recognizeShape(points) {
  if (points.length < 4) return null;
  const [x1, y1] = points[0], [x2, y2] = points.at(-1);
  let length = 0;
  for (let i = 1; i < points.length; i += 1) length += distance(...points[i - 1].slice(0, 2), ...points[i].slice(0, 2));
  if (length < 30) return null;
  const gap = distance(x1, y1, x2, y2);
  if (Math.max(...points.map(([x, y]) => distanceToSegment(x, y, x1, y1, x2, y2))) < length * 0.07) return { shape: 'line', x1, y1, x2, y2 };
  if (gap > length * 0.2) return null;
  const { x, y, w, h } = itemBounds({ type: 'stroke', points });
  if (w < 12 || h < 12) return null;
  const radii = points.map(([px, py]) => Math.hypot((px - x - w / 2) / (w / 2), (py - y - h / 2) / (h / 2)));
  if (radii.some(radius => Math.abs(radius - 1) > 0.25)) return null;
  // A loop that is almost round becomes a circle.
  const side = (w + h) / 2;
  const [width, height] = Math.abs(w - h) < side * 0.2 ? [side, side] : [w, h];
  return { shape: 'ellipse', x1: x + (w - width) / 2, y1: y + (h - height) / 2, x2: x + (w + width) / 2, y2: y + (h + height) / 2 };
}

export const EMPTY_INK = { items: [], spaces: {}, width: 0 };
const HISTORY_LIMIT = 100;

export function inkReducer(state, action) {
  if (action.type === 'load') return { key: action.key, past: [], present: action.ink, future: [] };
  if (action.type === 'commit') {
    if (action.ink === state.present) return state;
    return { ...state, past: [...state.past, state.present].slice(-HISTORY_LIMIT), present: action.ink, future: [] };
  }
  if (action.type === 'undo' && state.past.length) return { ...state, past: state.past.slice(0, -1), present: state.past.at(-1), future: [state.present, ...state.future] };
  if (action.type === 'redo' && state.future.length) return { ...state, past: [...state.past, state.present], present: state.future[0], future: state.future.slice(1) };
  return state;
}

// Opens blank room under a block of the page and moves down what was written below it.
export function addSpace(ink, block, bottom, height) {
  return {
    ...ink,
    spaces: { ...ink.spaces, [block]: (ink.spaces[block] || 0) + height },
    items: ink.items.map(item => (itemBounds(item).y >= bottom ? moveItem(item, 0, height) : item)),
  };
}

// `storage` is localStorage, or sessionStorage for what may go when the tab is closed.
export function readInk(key, storage = 'localStorage') {
  try {
    const saved = JSON.parse(window[storage].getItem(key));
    return Array.isArray(saved?.items) ? { ...EMPTY_INK, ...saved } : EMPTY_INK;
  } catch { return EMPTY_INK; }
}
export function writeInk(key, ink, storage = 'localStorage') {
  try {
    if (ink.items.length || Object.keys(ink.spaces).length) window[storage].setItem(key, JSON.stringify(ink));
    else window[storage].removeItem(key);
    return true;
  } catch { return false; }
}
