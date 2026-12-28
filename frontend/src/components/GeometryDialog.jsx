import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiMaximize, FiX, FiZoomIn, FiZoomOut } from 'react-icons/fi';
import ReviewText from './ReviewText';
import { compile, figureImage, isDrawable } from '../geometry/compile';
import { draw } from '../geometry/render';
import { MAX_TEXT } from '../geometry/text';
import { EXAMPLES } from '../geometry/examples';
import { htmlToTex, needsTexPaste } from '../utils/copyTex';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mathOf = text => /\$|\\[([]/.test(text) ? text.replace(/\\\(|\\\)/g, '$').replace(/\\\[|\\\]/g, '$$$$') : '';

/** Draws a figure from its statement. `initial` reopens one: { text, yaw, pitch, zoom, options }. */
export default function GeometryDialog({ initial, draft = '', onInsert, onClose }) {
  const dialog = useRef(null), svg = useRef(null), input = useRef(null), drag = useRef(null);
  const [text, setText] = useState((initial?.text || draft).slice(0, MAX_TEXT));
  const [options, setOptions] = useState({ faces: true, values: true, hidden: true, ...initial?.options });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const source = useDeferredValue(text.trim());
  const compiled = useMemo(() => compile(source), [source]);
  const { figure, scene, home } = compiled, ready = Boolean(source) && isDrawable(compiled);
  const view = useRef({ yaw: 0, pitch: 0.33, zoom: 1 }), opened = useRef(initial);

  useEffect(() => { const el = dialog.current; el.showModal(); input.current.focus(); return () => el.close(); }, []);

  const paint = useCallback(() => { if (svg.current) svg.current.innerHTML = ready ? draw(scene, { ...view.current, ...options, progress: Infinity, textScale: 1.25 }, 'light') : ''; }, [scene, ready, options]);
  useEffect(() => {
    if (home) view.current = { ...home, zoom: 1 };
    // Only the reopened statement keeps its saved angle; edited text gets a fresh view.
    const old = opened.current;
    if (old && source === old.text.trim()) ['yaw', 'pitch', 'zoom'].forEach(k => { if (Number.isFinite(old[k])) view.current[k] = old[k]; });
  }, [home, source]);
  useEffect(paint, [paint]);

  const zoom = k => { view.current.zoom = clamp(view.current.zoom * k, 0.4, 5); paint(); };
  const turn = (dx, dy) => { view.current.yaw -= dx; view.current.pitch = clamp(view.current.pitch + dy, -1.5, 1.5); paint(); };
  const reset = () => { view.current = { ...home, zoom: 1 }; paint(); };
  const move = event => {
    if (!drag.current || !figure.is3D) return;
    turn((event.clientX - drag.current[0]) * 0.009, (event.clientY - drag.current[1]) * 0.009);
    drag.current = [event.clientX, event.clientY];
  };
  const keys = event => {
    const way = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[event.key];
    if (way && figure.is3D) { event.preventDefault(); turn(...way); }
  };
  const paste = event => {
    const html = event.clipboardData.getData('text/html');
    const clean = needsTexPaste(html, event.clipboardData.getData('text/plain')) && htmlToTex(html);
    if (!clean) return;
    event.preventDefault();
    const { selectionStart: a, selectionEnd: b } = event.currentTarget;
    setText((text.slice(0, a) + clean + text.slice(b)).slice(0, MAX_TEXT));
  };
  const insert = async () => {
    // The statement on screen may be a moment ahead of the drawing.
    const now = text.trim() === source ? compiled : compile(text.trim());
    if (!isDrawable(now)) return;
    setBusy(true); setError('');
    try {
      const { yaw, pitch, zoom: z } = now === compiled ? view.current : { ...now.home, zoom: 1 };
      const image = await figureImage(now.scene, { yaw, pitch, zoom: z, ...options });
      const round = x => Math.round(x * 1000) / 1000;
      await onInsert({ ...image, alt: `Hình vẽ: ${now.figure.steps.join('; ')}`.slice(0, 240), geometry: encodeURIComponent(JSON.stringify({ text: text.trim(), yaw: round(yaw), pitch: round(pitch), zoom: round(z), options })) });
      onClose();
    } catch (e) { setError(e.response?.data?.message || e.message || 'Chưa chèn được hình. Vui lòng thử lại.'); setBusy(false); }
  };

  const math = mathOf(text);
  return createPortal(<dialog ref={dialog} className="geometry-dialog" aria-labelledby="geometry-dialog-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2 id="geometry-dialog-title">{initial ? 'Sửa hình học' : 'Chèn hình học'}</h2><button type="button" onClick={onClose} disabled={busy} aria-label="Đóng"><FiX /></button></header>
    <div className="geometry-dialog-body">
      <div className="geometry-dialog-text">
        <label htmlFor="geometry-dialog-input">Nội dung hình học</label>
        <textarea ref={input} id="geometry-dialog-input" rows={8} maxLength={MAX_TEXT} value={text} onChange={e => setText(e.target.value)} onPaste={paste} placeholder="Ví dụ: Cho tam giác ABC nhọn, các đường cao BD, CE cắt nhau tại H." />
        <select aria-label="Chọn đề mẫu" value={EXAMPLES.findIndex(e => e.text === text)} onChange={e => setText(EXAMPLES[e.target.value].text)}>
          <option value={-1} disabled>Chọn đề mẫu…</option>
          {EXAMPLES.map((e, i) => <option key={e.title} value={i}>{e.title}</option>)}
        </select>
        {math && <div className="geometry-dialog-math"><ReviewText>{math}</ReviewText></div>}
        {source && figure.warnings.length > 0 && <div className="geometry-dialog-warning" role="status">{figure.warnings.map(w => <p key={w}>{w}</p>)}</div>}
      </div>
      <div>
        <div className={`geometry-dialog-stage ${figure.is3D ? 'is-3d' : ''}`} tabIndex={figure.is3D ? 0 : undefined} role="group" aria-label={figure.is3D ? 'Hình không gian, kéo hoặc dùng phím mũi tên để xoay' : 'Hình xem trước'} onKeyDown={keys}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = [e.clientX, e.clientY]; }} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
          <svg ref={svg} viewBox="0 0 800 600" role="img" aria-label={ready ? figure.steps.join('. ') : 'Chưa có hình'} />
          {!ready && <p>Hình sẽ hiện ở đây khi bạn nhập đề.</p>}
        </div>
        <div className="geometry-dialog-options">
          <button type="button" onClick={() => zoom(1.2)} disabled={!ready} aria-label="Phóng to" title="Phóng to"><FiZoomIn /></button>
          <button type="button" onClick={() => zoom(1 / 1.2)} disabled={!ready} aria-label="Thu nhỏ" title="Thu nhỏ"><FiZoomOut /></button>
          <button type="button" onClick={reset} disabled={!ready} aria-label="Về góc nhìn ban đầu" title="Về góc nhìn ban đầu"><FiMaximize /></button>
          {[['faces', 'Tô màu'], ...(figure.is3D ? [['hidden', 'Nét khuất']] : []), ['values', 'Số đo']].map(([k, label]) => <label key={k}><input type="checkbox" checked={options[k]} onChange={() => setOptions(o => ({ ...o, [k]: !o[k] }))} /> {label}</label>)}
        </div>
      </div>
    </div>
    {error && <p className="geometry-dialog-warning" role="alert">{error}</p>}
    <footer><button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Hủy</button><button type="button" className="btn-primary" onClick={insert} disabled={!ready || busy}>{busy ? 'Đang chèn…' : initial ? 'Cập nhật hình' : 'Chèn vào bài'}</button></footer>
  </dialog>, document.body);
}
