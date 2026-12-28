import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FiAlertCircle, FiBox, FiCrosshair, FiDownload, FiImage, FiMaximize, FiMinimize, FiPause, FiPlay, FiRotateCw, FiZoomIn, FiZoomOut } from 'react-icons/fi';
import Navbar from '../components/Navbar';
import ReviewText from '../components/ReviewText';
import { StudyPageHeading } from '../components/StudyPageHeading';
import { useTheme } from '../context/ThemeContext';
import { compile, isDrawable } from '../geometry/compile';
import { draw, svgDocument } from '../geometry/render';
import { MAX_TEXT } from '../geometry/text';
import { htmlToTex, needsTexPaste } from '../utils/copyTex';
import { EXAMPLES } from '../geometry/examples';
import '../styles/geometry.css';

const DRAFT = 'toanthayhieu.geometry.draft';
const SPEED = 'toanthayhieu.geometry.seconds';
const readSeconds = () => { try { return Math.min(10, Math.max(0.5, Number(localStorage.getItem(SPEED)) || 1.5)); } catch { return 1.5; } };
const readDraft = () => { try { return localStorage.getItem(DRAFT) || ''; } catch { return ''; } };
const saveDraft = text => { try { localStorage.setItem(DRAFT, text); } catch { /* private mode */ } };
const calmMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function saveFile(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function GeometryPage({ embedded = false }) {
  const { theme } = useTheme();
  const [text, setText] = useState(() => readDraft() || EXAMPLES[0].text);
  const [source, setSource] = useState(text);
  const [options, setOptions] = useState({ faces: true, values: true, hidden: true });
  const [spinning, setSpinning] = useState(false);
  const [full, setFull] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(Infinity);
  const [seconds, setSeconds] = useState(readSeconds);
  const pace = useRef(seconds);
  const compiled = useMemo(() => compile(source), [source]);
  const { figure, scene, home } = compiled;
  const ready = isDrawable(compiled);
  const total = figure.steps.length;

  const output = useRef(null), svg = useRef(null), stage = useRef(null), frame = useRef(0), pointers = useRef(new Map());
  const view = useRef({ yaw: 0, pitch: 0.33, zoom: 1, progress: Infinity });

  // The picture is written straight into the SVG: turning it never re-renders React.
  const paint = useCallback(() => {
    frame.current = 0;
    if (svg.current) svg.current.innerHTML = ready ? draw(scene, { ...view.current, ...options }, theme) : '';
  }, [scene, ready, options, theme]);
  const request = useCallback(() => { if (!frame.current) frame.current = requestAnimationFrame(paint); }, [paint]);

  useEffect(() => {
    if (!home) return;
    Object.assign(view.current, home, { zoom: 1, progress: Infinity });
    setStep(Infinity); setPlaying(false);
    setSpinning(figure.is3D && !calmMotion());
  }, [home, figure]);
  useEffect(() => {
    paint();
    return () => { cancelAnimationFrame(frame.current); frame.current = 0; };
  }, [paint, step]);

  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => { view.current.textScale = clamp(600 / Math.max(1, Math.min(entry.contentRect.width, entry.contentRect.height * 4 / 3)), 1, 1.7); request(); });
    watcher.observe(stage.current);
    return () => watcher.disconnect();
  }, [request]);

  // One loop for turning and step-by-step drawing; it exists only while something moves on screen.
  useEffect(() => {
    if (!ready || (!spinning && !playing)) return undefined;
    let id = 0, last = 0, visible = true;
    const tick = now => {
      id = 0;
      const dt = Math.min(0.1, last ? (now - last) / 1000 : 0);
      // 30 frames a second is smooth here and halves the work on phones.
      if (last && dt < 0.03) { id = requestAnimationFrame(tick); return; }
      last = now;
      if (spinning && !pointers.current.size) view.current.yaw += dt * 0.35;
      if (playing) {
        view.current.progress += dt / pace.current;
        const reached = Math.ceil(view.current.progress);
        if (view.current.progress >= total) { view.current.progress = Infinity; setPlaying(false); setStep(Infinity); } else setStep(old => old === reached ? old : reached);
      }
      paint();
      if (visible) id = requestAnimationFrame(tick);
    };
    const watcher = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; last = 0; if (visible && !id) id = requestAnimationFrame(tick); });
    watcher.observe(stage.current);
    return () => { watcher.disconnect(); cancelAnimationFrame(id); };
  }, [spinning, playing, ready, paint, total]);

  const generate = (value = text) => {
    const next = value.trim();
    if (!next) { toast.error('Hãy nhập nội dung hình học trước.'); return; }
    saveDraft(next); setSource(next);
    if (window.innerWidth < 900) stage.current?.scrollIntoView({ behavior: calmMotion() ? 'auto' : 'smooth', block: 'center' });
  };
  const useExample = event => {
    const example = EXAMPLES[event.target.value];
    if (example) { setText(example.text); generate(example.text); }
  };
  const zoom = factor => { view.current.zoom = clamp(view.current.zoom * factor, 0.4, 5); request(); };
  const reset = () => { Object.assign(view.current, home, { zoom: 1 }); setSpinning(false); request(); };
  const turn = (dx, dy) => { view.current.yaw -= dx; view.current.pitch = clamp(view.current.pitch + dy, -1.5, 1.5); request(); };
  const showStep = value => { setPlaying(false); view.current.progress = value >= total ? Infinity : value; setStep(value >= total ? Infinity : value); };
  const play = () => {
    if (playing) { showStep(Math.max(1, Math.ceil(view.current.progress))); return; }
    if (view.current.progress >= total) view.current.progress = 0;
    setPlaying(true);
  };

  useEffect(() => {
    const el = stage.current;
    // React listens to wheel passively, so page scrolling could not be held back otherwise.
    const wheel = event => { if (!event.ctrlKey && !event.metaKey) return; event.preventDefault(); zoom(Math.exp(-event.deltaY * 0.002)); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });
  // The class alone already covers the page: iPhones have no fullscreen for page parts.
  const toggleFull = () => {
    if (full) { if (document.fullscreenElement) document.exitFullscreen(); setFull(false); return; }
    // Holds the page's height while the picture is lifted out, so closing returns to the same place.
    output.current.parentElement.style.minHeight = `${output.current.parentElement.offsetHeight}px`;
    setFull(true);
    output.current.requestFullscreen?.()?.catch(() => { /* refused: the covering view stays */ });
  };
  useEffect(() => {
    if (!full) return undefined;
    const layout = output.current.parentElement;
    const change = () => { if (!document.fullscreenElement) setFull(false); };
    const escape = event => { if (event.key === 'Escape' && !document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', change); window.addEventListener('keydown', escape);
    return () => { layout.style.minHeight = ''; document.removeEventListener('fullscreenchange', change); window.removeEventListener('keydown', escape); };
  }, [full]);
  const pointerDown = event => { event.currentTarget.setPointerCapture(event.pointerId); pointers.current.set(event.pointerId, [event.clientX, event.clientY]); if (figure.is3D) setSpinning(false); };
  const pointerMove = event => {
    const map = pointers.current, old = map.get(event.pointerId);
    if (!old) return;
    const other = [...map].find(([id]) => id !== event.pointerId)?.[1], now = [event.clientX, event.clientY];
    if (other) { const gap = p => Math.hypot(p[0] - other[0], p[1] - other[1]); if (gap(old) > 10) zoom(gap(now) / gap(old)); }
    else if (figure.is3D) turn((now[0] - old[0]) * 0.009, (now[1] - old[1]) * 0.009);
    map.set(event.pointerId, now);
  };
  const pointerUp = event => pointers.current.delete(event.pointerId);
  const keyDown = event => {
    const moves = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
    if (figure.is3D && moves[event.key]) { event.preventDefault(); setSpinning(false); turn(...moves[event.key]); }
    else if (event.key === '+' || event.key === '=') zoom(1.15); else if (event.key === '-') zoom(1 / 1.15);
  };

  const exportImage = async type => {
    const markup = svgDocument(scene, { ...view.current, ...options });
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    if (type === 'svg') { saveFile(blob, 'hinh-hoc.svg'); return; }
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
      const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 1200 });
      canvas.getContext('2d').drawImage(image, 0, 0, 1600, 1200);
      const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!png) throw new Error('empty');
      saveFile(png, 'hinh-hoc.png');
    } catch { toast.error('Trình duyệt không xuất được PNG, hãy thử tải SVG.'); } finally { URL.revokeObjectURL(url); }
  };
  const changePace = event => {
    const value = Number(event.target.value);
    // Read by the running loop, so the speed also changes in the middle of a drawing.
    pace.current = value; setSeconds(value);
    try { localStorage.setItem(SPEED, String(value)); } catch { /* private mode */ }
  };
  const pasteFormula = event => {
    const html = event.clipboardData.getData('text/html');
    if (!needsTexPaste(html, event.clipboardData.getData('text/plain'))) return;
    const clean = htmlToTex(html);
    if (!clean) return;
    event.preventDefault();
    const box = event.currentTarget, start = box.selectionStart, next = (text.slice(0, start) + clean + text.slice(box.selectionEnd)).slice(0, MAX_TEXT);
    setText(next);
    requestAnimationFrame(() => box.setSelectionRange(start + clean.length, start + clean.length));
  };
  const formulaText = useMemo(() => /\$|\\[([]/.test(text) ? text.replace(/\\\(|\\\)/g, '$').replace(/\\\[|\\\]/g, '$$$$') : '', [text]);
  const toggle = key => setOptions(old => ({ ...old, [key]: !old[key] }));

  const Content = embedded ? 'div' : 'main'; // The admin layout already has a <main> and its own navigation.
  return <div className={`study-page geometry-page ${embedded ? 'is-embedded' : ''}`} data-theme={theme}>
    {!embedded && <Navbar />}
    <Content className="study-content">
      <StudyPageHeading icon={FiBox} eyebrow="GÕ ĐỀ BÀI. THẤY NGAY HÌNH." title="Mô phỏng hình học." description="Nhập nội dung hình học bằng tiếng Việt, hình được dựng ngay trên máy của bạn. Hình không gian có thể xoay để nhìn từ mọi phía." />
      <div className="geometry-layout">
        <section className="study-panel geometry-input" aria-label="Nội dung hình học">
          <label htmlFor="geometry-example">Chọn đề mẫu</label>
          <select id="geometry-example" value={EXAMPLES.findIndex(e => e.text === text)} onChange={useExample}>
            <option value={-1} disabled>Đề của bạn</option>
            {['Hình không gian', 'Hình phẳng'].map(group => <optgroup key={group} label={group}>{EXAMPLES.map((e, i) => e.group === group && <option key={e.title} value={i}>{e.title}</option>)}</optgroup>)}
          </select>
          <label htmlFor="geometry-text">Nội dung hình học</label>
          <textarea id="geometry-text" rows={9} maxLength={MAX_TEXT} value={text} onChange={e => setText(e.target.value)} onPaste={pasteFormula} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) generate(); }} placeholder="Ví dụ: Cho hình chóp S.ABCD có đáy ABCD là hình vuông cạnh a, SA vuông góc với mặt phẳng (ABCD)…" aria-describedby="geometry-help" />
          <p id="geometry-help" className="geometry-help">Viết tên điểm bằng chữ in hoa. Dán được đề có công thức KaTeX/LaTeX, ví dụ $\triangle ABC$, $BD \perp AC$.</p>
          {formulaText && <div className="geometry-preview" aria-label="Xem trước đề bài"><ReviewText>{formulaText}</ReviewText></div>}
          <button type="button" className="btn-primary geometry-generate" onClick={() => generate()}><FiBox aria-hidden="true" /> Dựng hình</button>
          {figure.warnings.length > 0 && <div className="geometry-warnings" role="status"><FiAlertCircle aria-hidden="true" /><div>{figure.warnings.map(w => <p key={w}>{w}</p>)}</div></div>}
        </section>

        <section ref={output} className={`study-panel geometry-output ${full ? 'is-full' : ''}`} aria-label="Hình vẽ">
          <div ref={stage} className={`geometry-stage ${figure.is3D ? 'is-3d' : ''}`} tabIndex={0} role="group" aria-label={figure.is3D ? 'Hình không gian. Kéo hoặc dùng phím mũi tên để xoay, phím cộng và trừ để phóng to, thu nhỏ.' : 'Hình phẳng. Dùng phím cộng và trừ để phóng to, thu nhỏ.'}
            onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onKeyDown={keyDown}>
            <svg ref={svg} viewBox="0 0 800 600" role="img" aria-label={figure.steps.join('. ') || 'Chưa có hình'} />
            {!ready && <p className="geometry-empty">Chưa có hình để hiển thị.<br />Hãy sửa nội dung hoặc chọn một đề mẫu.</p>}
          </div>
          <div className="geometry-tools" role="group" aria-label="Góc nhìn">
            {figure.is3D && <button type="button" aria-pressed={spinning} onClick={() => setSpinning(v => !v)} disabled={!ready}><FiRotateCw aria-hidden="true" /> Tự xoay</button>}
            <button type="button" onClick={() => zoom(1.2)} disabled={!ready} aria-label="Phóng to" title="Phóng to"><FiZoomIn /></button>
            <button type="button" onClick={() => zoom(1 / 1.2)} disabled={!ready} aria-label="Thu nhỏ" title="Thu nhỏ"><FiZoomOut /></button>
            <button type="button" onClick={reset} disabled={!ready} aria-label="Về góc nhìn ban đầu" title="Về góc nhìn ban đầu"><FiCrosshair /></button>
            <button type="button" onClick={toggleFull} disabled={!ready && !full}>{full ? <><FiMinimize aria-hidden="true" /> Thoát (Esc)</> : <><FiMaximize aria-hidden="true" /> Toàn màn hình</>}</button>
            <span className="geometry-spacer" />
            <button type="button" onClick={() => exportImage('png')} disabled={!ready}><FiImage aria-hidden="true" /> Tải PNG</button>
            <button type="button" onClick={() => exportImage('svg')} disabled={!ready}><FiDownload aria-hidden="true" /> Tải SVG</button>
          </div>
          <div className="geometry-options">
            <label><input type="checkbox" checked={options.faces} onChange={() => toggle('faces')} /> Tô màu mặt</label>
            {figure.is3D && <label><input type="checkbox" checked={options.hidden} onChange={() => toggle('hidden')} /> Hiện nét khuất</label>}
            <label><input type="checkbox" checked={options.values} onChange={() => toggle('values')} /> Hiện số đo</label>
          </div>
          {total > 0 && <div className="geometry-steps">
            <div className="geometry-steps-head"><h2>Các bước dựng hình</h2><button type="button" onClick={play}>{playing ? <><FiPause aria-hidden="true" /> Tạm dừng</> : <><FiPlay aria-hidden="true" /> Dựng từng bước</>}</button></div>
            <label className="geometry-pace">Thời gian mỗi bước <input type="range" min="0.5" max="10" step="0.5" value={seconds} onChange={changePace} aria-valuetext={`${seconds} giây`} /><output>{String(seconds).replace('.', ',')} giây</output></label>
            <ol>{figure.steps.map((s, i) => <li key={i}><button type="button" className={i + 1 > step ? 'is-later' : ''} aria-current={i + 1 === Math.min(step, total) ? 'step' : undefined} onClick={() => showStep(i + 1)}><span>{i + 1}</span>{s}</button></li>)}</ol>
          </div>}
        </section>
      </div>
    </Content>
  </div>;
}
