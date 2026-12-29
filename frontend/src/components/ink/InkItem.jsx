import { memo } from 'react';
import FigureDrawing from './FigureDrawing';
import { HIGHLIGHTER_SCALE, shapePath, strokePath } from '../../utils/ink';

// Items never change in place, so a finished stroke is drawn only once.
function InkItem({ item }) {
  if (item.type === 'figure') return <g data-ink-item={item.id} transform={`translate(${item.x} ${item.y})`}>
    <rect width={item.w} height={item.h} rx="8" fill="#fff" stroke="#dce0e7" />
    {item.data.markup
      ? <svg width={item.w} height={item.h} viewBox={item.data.box.join(' ')} dangerouslySetInnerHTML={{ __html: item.data.markup }} />
      : <FigureDrawing data={item.data} w={item.w} h={item.h} />}
  </g>;
  if (item.type === 'shape') return <g data-ink-item={item.id}>
    <path d={shapePath(item)} fill="none" stroke={item.color} strokeWidth={item.size} strokeLinecap="round" strokeLinejoin="round" />
    {item.shape === 'axes' && <g fill={item.color} fontSize="14" fontStyle="italic" fontFamily="'Times New Roman', serif">
      <text x={Math.max(item.x1, item.x2) - 6} y={(item.y1 + item.y2) / 2 + 18}>x</text>
      <text x={(item.x1 + item.x2) / 2 + 10} y={Math.min(item.y1, item.y2) + 8}>y</text>
      <text x={(item.x1 + item.x2) / 2 - 14} y={(item.y1 + item.y2) / 2 + 16}>O</text>
    </g>}
  </g>;
  const highlighter = item.tool === 'highlighter';
  return <g data-ink-item={item.id}>
    <path d={strokePath(item)} fill={highlighter ? 'none' : item.color} stroke={highlighter ? item.color : 'none'}
      strokeWidth={highlighter ? item.size * HIGHLIGHTER_SCALE : undefined} strokeOpacity={highlighter ? 0.35 : undefined} strokeLinecap="round" strokeLinejoin="round" />
  </g>;
}

export default memo(InkItem);
