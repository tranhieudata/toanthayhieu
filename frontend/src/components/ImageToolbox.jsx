import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FiAlignCenter, FiAlignLeft, FiAlignRight, FiCornerLeftUp, FiCornerRightDown, FiEdit3, FiRefreshCw, FiTrash2, FiType, FiX } from 'react-icons/fi';
import { fitToolbox, resizedWidth } from '../utils/imageToolbox';

const ALIGN = [['', 'Căn trái', FiAlignLeft], ['center', 'Căn giữa', FiAlignCenter], ['right', 'Căn phải', FiAlignRight]];

/** Frame, corner handles and buttons drawn right at the selected picture. */
export default function ImageToolbox({ node, image, wrapper, onResize, onAlign, onAlt, onLine, onReplace, onEditGeometry, onDelete, onClose }) {
  const frame = useRef(null), bar = useRef(null), drag = useRef(null);
  const [ghost, setGhost] = useState(null);
  const [widthText, setWidthText] = useState(null);
  const [showAlt, setShowAlt] = useState(false);

  const place = useRef(null);
  place.current = () => {
    if (!frame.current || !node.isConnected) return;
    const box = wrapper.current.getBoundingClientRect(), pic = node.getBoundingClientRect(), text = node.closest('.ql-container');
    const { left, right } = text.getBoundingClientRect(), page = { left, right, top: text.previousElementSibling.getBoundingClientRect().bottom };
    const put = (el, left, top) => { el.style.left = `${left - box.left}px`; el.style.top = `${top - box.top}px`; };
    if (!drag.current) { put(frame.current, pic.left, pic.top); frame.current.style.width = `${pic.width}px`; frame.current.style.height = `${pic.height}px`; }
    const spot = fitToolbox(pic, { width: bar.current.offsetWidth, height: bar.current.offsetHeight }, page, window.innerHeight);
    put(bar.current, spot.left, spot.top);
  };
  useLayoutEffect(() => place.current());
  useEffect(() => {
    const update = () => place.current(), watcher = new ResizeObserver(update);
    [node, bar.current, wrapper.current].forEach(el => watcher.observe(el));
    window.addEventListener('scroll', update, true); window.addEventListener('resize', update);
    return () => { watcher.disconnect(); window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); };
  }, [node, wrapper]);
  useEffect(() => { setWidthText(null); setShowAlt(false); }, [node]);

  const start = side => event => {
    if (event.button) return;
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
    const { width, height } = node.getBoundingClientRect(), line = getComputedStyle(node.parentElement);
    drag.current = { side, x: event.clientX, width, ratio: height / width, max: node.parentElement.clientWidth - parseFloat(line.paddingLeft) - parseFloat(line.paddingRight), now: null };
  };
  const move = event => {
    const d = drag.current;
    if (!d) return;
    d.now = resizedWidth(d, event.clientX - d.x, image.align);
    const el = frame.current, box = wrapper.current.getBoundingClientRect(), pic = node.getBoundingClientRect();
    const left = image.align === 'center' ? pic.left + (pic.width - d.now) / 2 : image.align === 'right' ? pic.right - d.now : pic.left;
    el.style.left = `${left - box.left}px`; el.style.width = `${d.now}px`; el.style.height = `${d.now * d.ratio}px`;
    setGhost(d.now);
  };
  // The document changes once, on release, so one Ctrl+Z restores the old size.
  const stop = save => () => { const d = drag.current; drag.current = null; setGhost(null); if (save && d?.now && d.now !== Math.round(d.width)) onResize(String(d.now)); };

  const commitWidth = event => {
    const width = Math.round(Number(event.target.value));
    if (widthText !== null && width >= 32 && width <= 2400) onResize(String(width));
    setWidthText(null);
  };
  const button = (label, Icon, onClick, extra) => <button type="button" title={label} aria-label={label} onClick={onClick} {...extra}><Icon aria-hidden="true" /></button>;

  return <>
    <div ref={frame} className="image-frame">
      {ghost && <><img src={node.src} alt="" /><output>{ghost} px</output></>}
      {['nw', 'ne', 'sw', 'se'].map(corner => <span key={corner} className={`image-handle is-${corner}`} aria-hidden="true" title="Kéo để đổi kích thước"
        onPointerDown={start(corner[1] === 'w' ? -1 : 1)} onPointerMove={move} onPointerUp={stop(true)} onPointerCancel={stop(false)} />)}
    </div>
    <div ref={bar} className={`image-toolbox ${ghost ? 'is-resizing' : ''}`} role="toolbar" aria-label="Chỉnh hình đã chọn"
      onMouseDown={event => { if (!event.target.closest('input')) event.preventDefault(); }}>
      {image.geometry && <button type="button" className="is-wide" onClick={onEditGeometry}><FiEdit3 aria-hidden="true" /> Sửa hình</button>}
      <span className="image-toolbox-group">{[25, 50, 75, 100].map(size => <button type="button" key={size} title={`Rộng ${size}% trang`} aria-pressed={image.width === `${size}%`} onClick={() => onResize(`${size}%`)}>{size}%</button>)}</span>
      <label title="Chiều rộng tính bằng px"><input type="number" min="32" max="2400" aria-label="Chiều rộng (px)" value={widthText ?? image.displayWidth}
        onChange={event => setWidthText(event.target.value)} onBlur={commitWidth}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} /> px</label>
      <span className="image-toolbox-group">{ALIGN.map(([align, label, Icon]) => <span key={label}>{button(label, Icon, () => onAlign(align), { 'aria-pressed': image.align === align })}</span>)}</span>
      <span className="image-toolbox-group">
        {button('Viết thêm dòng phía trên', FiCornerLeftUp, () => onLine(true))}
        {button('Viết thêm dòng phía dưới', FiCornerRightDown, () => onLine(false))}
        {button('Mô tả hình', FiType, () => setShowAlt(v => !v), { 'aria-expanded': showAlt })}
        {button('Thay bằng ảnh khác', FiRefreshCw, onReplace)}
        {button('Xóa hình', FiTrash2, onDelete, { className: 'is-danger' })}
        {button('Đóng', FiX, onClose)}
      </span>
      {showAlt && <input className="image-toolbox-alt" type="text" autoFocus value={image.alt} aria-label="Mô tả hình" placeholder="Mô tả nội dung hình" onChange={event => onAlt(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); setShowAlt(false); } }} />}
    </div>
  </>;
}
