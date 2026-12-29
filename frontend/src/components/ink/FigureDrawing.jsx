import { memo } from 'react';
import { figureProjector, functionPath, labelOffset } from '../../utils/figureLayout';

const CURVE_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2'];
const INK = '#111827';
const unit = ([ax, ay], [bx, by]) => { const length = Math.hypot(bx - ax, by - ay) || 1; return [(bx - ax) / length, (by - ay) / length]; };

function axisStep(span) {
  const raw = span / 8, power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map(step => step * power).find(step => step >= raw);
}

function Axes({ view }) {
  const { extent: { xMin, xMax, yMin, yMax }, project } = view;
  const [ox, oy] = [Math.min(Math.max(0, xMin), xMax), Math.min(Math.max(0, yMin), yMax)];
  const [left, y] = project([xMin, oy]), [right] = project([xMax, oy]), [x, bottom] = project([ox, yMin]), [, top] = project([ox, yMax]);
  const ticks = (min, max) => {
    const step = axisStep(max - min), result = [];
    for (let i = Math.ceil(min / step); i * step < max - step * 0.3; i += 1) if (i) result.push(Number((i * step).toFixed(6)));
    return result;
  };
  const [endX, endY] = [right + 12, top - 12];
  return <g stroke={INK} strokeWidth="1" fill="none">
    <path d={`M${left - 8} ${y}H${endX}m-6 -3l6 3l-6 3M${x} ${bottom + 8}V${endY}m-3 6l3 -6l3 6`} />
    {ticks(xMin, xMax).map(value => { const [px] = project([value, oy]); return <g key={`x${value}`}><path d={`M${px} ${y - 3}v6`} /><text x={px} y={y + 13} textAnchor="middle" fontSize="9">{String(value).replace('.', ',')}</text></g>; })}
    {ticks(yMin, yMax).map(value => { const [, py] = project([ox, value]); return <g key={`y${value}`}><path d={`M${x - 3} ${py}h6`} /><text x={x - 6} y={py + 3} textAnchor="end" fontSize="9">{String(value).replace('.', ',')}</text></g>; })}
    <text x={endX} y={y + 13} textAnchor="end" fontStyle="italic">x</text>
    <text x={x + 8} y={endY + 8} fontStyle="italic">y</text>
    <text x={x - 5} y={y + 13} textAnchor="end" fontSize="10">O</text>
  </g>;
}

// `data` comes from POST /api/figures, already checked and computed by the server.
function FigureDrawing({ data, w, h }) {
  const view = figureProjector(data, w, h);
  const { project, sx, sy } = view;
  const at = point => project(point).map(value => Number(value.toFixed(1)));
  const reach = (w + h) * 2;
  const clip = `figure-${Math.round(w)}-${Math.round(h)}`;
  const middle = data.points.length ? project([
    data.points.reduce((sum, point) => sum + point.x, 0) / data.points.length, data.points.reduce((sum, point) => sum + point.y, 0) / data.points.length,
  ]) : [w / 2, h / 2];

  return <g fontFamily="'Times New Roman', serif" fontSize="14" strokeLinecap="round" strokeLinejoin="round">
    <clipPath id={clip}><rect x="2" y="2" width={w - 4} height={h - 4} /></clipPath>
    <g clipPath={`url(#${clip})`}>
      {data.range && <Axes view={view} />}
      <g fill="none" stroke={INK} strokeWidth="1.4">
        {data.circles.map((circle, index) => {
          const [cx, cy] = at(circle.center), rx = circle.r * sx, ry = circle.r * sy * circle.flat, dash = circle.dashed ? '5 4' : undefined;
          if (!circle.arc) return <ellipse key={index} cx={cx} cy={cy} rx={rx} ry={ry} strokeDasharray={dash} />;
          const [from, to] = circle.arc.map(at);
          const [start, end] = circle.arc.map(([x, y]) => Math.atan2(y - circle.center[1], x - circle.center[0]));
          const large = (end - start + Math.PI * 2) % (Math.PI * 2) > Math.PI ? 1 : 0;
          return <path key={index} d={`M${from}A${rx} ${ry} 0 ${large} 0 ${to}`} strokeDasharray={dash} />;
        })}
        {data.segments.map((segment, index) => {
          const a = at(segment.a), b = at(segment.b), [ux, uy] = unit(a, b);
          const start = segment.extend === 'line' ? [a[0] - ux * reach, a[1] - uy * reach] : a;
          const end = segment.extend ? [b[0] + ux * reach, b[1] + uy * reach] : b;
          return <path key={index} d={`M${start}L${end}`} strokeDasharray={segment.dashed ? '5 4' : undefined} />;
        })}
        {data.rightAngles.map((points, index) => {
          const [a, v, b] = points.map(at), [ax, ay] = unit(v, a), [bx, by] = unit(v, b), size = 9;
          return <path key={index} strokeWidth="1" d={`M${v[0] + ax * size} ${v[1] + ay * size}l${bx * size} ${by * size}l${-ax * size} ${-ay * size}`} />;
        })}
        {data.angles.map(({ points }, index) => {
          const [a, v, b] = points.map(at), [ax, ay] = unit(v, a), [bx, by] = unit(v, b), size = 16 + (index % 2) * 4;
          return <path key={index} strokeWidth="1" d={`M${v[0] + ax * size} ${v[1] + ay * size}A${size} ${size} 0 0 ${ax * by - ay * bx > 0 ? 1 : 0} ${v[0] + bx * size} ${v[1] + by * size}`} />;
        })}
        {data.equalSegments.flatMap((group, mark) => group.map((pair, index) => {
          const [a, b] = pair.map(at), [ux, uy] = unit(a, b), half = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          // Beside a named point the mark would look like part of another line.
          const taken = data.points.some(point => { const [x, y] = at([point.x, point.y]); return Math.hypot(x - half[0], y - half[1]) < 8; });
          const aside = taken ? Math.hypot(b[0] - a[0], b[1] - a[1]) / 5 : 0;
          const cx = half[0] + ux * aside, cy = half[1] + uy * aside;
          return <path key={`${mark}-${index}`} strokeWidth="1.2" d={Array.from({ length: (mark % 3) + 1 }, (_, i) => {
            const shift = (i - (mark % 3) / 2) * 4;
            return `M${cx + ux * shift - uy * 5} ${cy + uy * shift + ux * 5}l${uy * 10} ${-ux * 10}`;
          }).join('')} />;
        }))}
        {data.functions.map((item, index) => <path key={index} d={functionPath(item, view)} stroke={CURVE_COLORS[index % CURVE_COLORS.length]} strokeWidth="1.8" strokeDasharray={item.dashed ? '5 4' : undefined} />)}
      </g>
    </g>
    <g fill={INK} stroke="#fff" strokeWidth="3" paintOrder="stroke">
      {data.angles.filter(angle => angle.label).map(({ points, label }, index) => {
        const [a, v, b] = points.map(at), [ax, ay] = unit(v, a), [bx, by] = unit(v, b), [ux, uy] = unit([0, 0], [ax + bx, ay + by]);
        return <text key={index} x={v[0] + ux * 32} y={v[1] + uy * 32 + 4} textAnchor="middle" fontSize="12">{label}</text>;
      })}
      {data.segments.filter(segment => segment.label).map(({ a, b, label }, index) => {
        const [p, q] = [at(a), at(b)], [ux, uy] = unit(p, q), cx = (p[0] + q[0]) / 2, cy = (p[1] + q[1]) / 2;
        // The outer side of the figure is the one away from its centre.
        const side = (cx - middle[0]) * -uy + (cy - middle[1]) * ux >= 0 ? 1 : -1;
        return <text key={index} x={cx - uy * side * (12 + label.length * 2 * Math.abs(uy))} y={cy + ux * side * 12 + 4} textAnchor="middle" fontSize="12">{label}</text>;
      })}
      {data.points.map(point => {
        const [x, y] = at([point.x, point.y]), [dx, dy] = labelOffset(point, data);
        return <g key={point.name}><circle cx={x} cy={y} r="2" stroke="none" /><text x={x + dx * 13} y={y - dy * 13 + 5} textAnchor="middle" fontStyle="italic">{point.name}</text></g>;
      })}
      {data.functions.filter(item => item.label).map((item, index) => <text key={index} x="10" y={18 + index * 17} fontSize="12" fill={CURVE_COLORS[data.functions.indexOf(item) % CURVE_COLORS.length]}>{item.label}</text>)}
    </g>
  </g>;
}

export default memo(FigureDrawing);
