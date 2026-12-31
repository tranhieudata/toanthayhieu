import {
  LuCircle, LuEraser, LuHand, LuHighlighter, LuLasso, LuMinus, LuMousePointer2, LuMoveUpRight, LuNetwork, LuPen, LuPrinter, LuRedo2, LuShapes, LuSparkles,
  LuSquare, LuTrash2, LuTriangle, LuUndo2, LuUnfoldVertical,
} from 'react-icons/lu';
import { PEN_SIZES } from '../../utils/ink';

export const PEN_COLORS = [['currentColor', 'Đen'], ['#2563eb', 'Xanh dương'], ['#dc2626', 'Đỏ'], ['#16a34a', 'Xanh lá'], ['#ea580c', 'Cam'], ['#9333ea', 'Tím']];
export const MARKER_COLORS = [['#facc15', 'Vàng'], ['#4ade80', 'Xanh lá'], ['#38bdf8', 'Xanh dương'], ['#f472b6', 'Hồng']];
const SHAPES = [
  ['line', 'Đoạn thẳng', <LuMinus key="i" />], ['arrow', 'Mũi tên', <LuMoveUpRight key="i" />], ['rectangle', 'Hình chữ nhật', <LuSquare key="i" />],
  ['triangle', 'Tam giác', <LuTriangle key="i" />], ['ellipse', 'Đường tròn, elip', <LuCircle key="i" />],
  ['axes', 'Hệ trục Oxy', <svg key="i" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 14h20m-3-3 3 3-3 3M9 22V2M6 5l3-3 3 3" /></svg>],
];
const TOOLS = [
  ['view', 'Xem, bôi đen chữ', LuMousePointer2], ['pen', 'Bút viết', LuPen], ['highlighter', 'Bút dạ quang', LuHighlighter], ['eraser', 'Tẩy', LuEraser],
  ['shape', 'Hình khối', LuShapes], ['lasso', 'Khoanh để di chuyển, xóa', LuLasso], ['space', 'Chèn chỗ trống dưới câu hỏi', LuUnfoldVertical], ['figure', 'Hình gợi ý từ đề bài', LuSparkles],
  ['backward', 'Sơ đồ tư duy ngược', LuNetwork],
];
const HINTS = {
  view: 'Bôi đen câu hỏi để xem hình gợi ý, tư duy ngược.', space: 'Chạm vào câu hỏi để thêm chỗ trống bên dưới.', figure: 'Chạm vào câu hỏi để xem hình gợi ý.', backward: 'Chạm vào bài toán để lập sơ đồ tư duy ngược.', lasso: 'Khoanh quanh nét viết hoặc chạm vào hình để chọn.',
};

export default function InkToolbar({ tool, prefs, onTool, onPrefs, canUndo, canRedo, onUndo, onRedo, isEmpty, onClear, onPrint, flat = false }) {
  const marker = tool === 'highlighter';
  const colors = marker ? MARKER_COLORS : PEN_COLORS;
  const colorKey = marker ? 'markerColor' : 'color';
  const writes = ['pen', 'highlighter', 'shape'].includes(tool);
  const button = (label, icon, props) => <button type="button" title={label} aria-label={label} className="ink-button" {...props}>{icon}</button>;

  return (
    <div className={`ink-toolbar print:hidden ${flat ? 'is-flat' : ''}`} role="toolbar" aria-label="Công cụ viết lên bài">
      <div className="ink-row">
        {TOOLS.map(([key, label, Icon]) => <button key={key} type="button" title={label} aria-label={label} aria-pressed={tool === key} onClick={() => onTool(key)}
          className={`ink-button ${tool === key ? 'is-active' : ''}`}><Icon /></button>)}
        <span className="ink-divider" />
        {button('Hoàn tác', <LuUndo2 />, { onClick: onUndo, disabled: !canUndo })}
        {button('Làm lại', <LuRedo2 />, { onClick: onRedo, disabled: !canRedo })}
        {button('Xóa tất cả', <LuTrash2 />, { onClick: onClear, disabled: isEmpty })}
        {onPrint && <><span className="ink-divider" /><button type="button" onClick={onPrint} className="ink-print"><LuPrinter /> In bài</button></>}
      </div>
      {/* Always there: a toolbar that changes height would make the page jump. */}
      <div className="ink-row ink-options">
        {writes && <>
          {tool === 'shape' && <>{SHAPES.map(([key, label, icon]) => <button key={key} type="button" title={label} aria-label={label} aria-pressed={prefs.shape === key}
            onClick={() => onPrefs({ shape: key })} className={`ink-button ${prefs.shape === key ? 'is-active' : ''}`}>{icon}</button>)}<span className="ink-divider" /></>}
          {colors.map(([value, label]) => <button key={value} type="button" title={label} aria-label={`Màu ${label.toLowerCase()}`} aria-pressed={prefs[colorKey] === value}
            onClick={() => onPrefs({ [colorKey]: value })} className={`ink-color ${prefs[colorKey] === value ? 'is-active' : ''}`} style={{ '--ink': value }} />)}
          {!marker && <label className={`ink-color ink-color-custom ${colors.some(([value]) => value === prefs.color) ? '' : 'is-active'}`} title="Chọn màu khác">
            <input type="color" aria-label="Chọn màu khác" value={prefs.color.startsWith('#') ? prefs.color : '#111827'} onChange={event => onPrefs({ color: event.target.value })} />
          </label>}
          <span className="ink-divider" />
          {PEN_SIZES.map((size, index) => <button key={size} type="button" title={['Nét mảnh', 'Nét vừa', 'Nét đậm'][index]} aria-label={['Nét mảnh', 'Nét vừa', 'Nét đậm'][index]} aria-pressed={prefs.size === size}
            onClick={() => onPrefs({ size })} className={`ink-button ${prefs.size === size ? 'is-active' : ''}`}><span className="ink-dot" style={{ width: size * 2 + 3, height: size * 2 + 3 }} /></button>)}
        </>}
        {tool === 'eraser' && [[false, 'Tẩy từng phần'], [true, 'Tẩy cả nét']].map(([value, label]) => <button key={label} type="button" aria-pressed={prefs.wholeStroke === value}
          onClick={() => onPrefs({ wholeStroke: value })} className={`ink-choice ${prefs.wholeStroke === value ? 'is-active' : ''}`}>{label}</button>)}
        {HINTS[tool] && <span className="ink-hint">{HINTS[tool]}</span>}
        {(writes || tool === 'eraser' || tool === 'lasso') && <button type="button" aria-pressed={prefs.finger} onClick={() => onPrefs({ finger: !prefs.finger })}
          title={prefs.finger ? 'Một ngón để vẽ, hai ngón để cuộn' : 'Ngón tay chỉ dùng để cuộn trang'} className={`ink-choice ml-auto ${prefs.finger ? 'is-active' : ''}`}><LuHand /> Vẽ bằng ngón tay</button>}
      </div>
    </div>
  );
}
