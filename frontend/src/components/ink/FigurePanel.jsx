import { useEffect, useMemo, useRef, useState } from 'react';
import { LuRefreshCw, LuX } from 'react-icons/lu';
import api from '../../api/axios';
import FigureDrawing from './FigureDrawing';
import { figureSize } from '../../utils/figureLayout';

const loadEngine = () => import('../../utils/questionGeometry');
const PADDING = 12;

// The figure as drawn by the engine of the simulator; a solid can be turned before it is inserted.
function GeometryPreview({ engine, compiled, maxWidth, onInsert }) {
  const { figure, scene, home } = compiled;
  const [view, setView] = useState(home);
  const group = useRef(null);
  const drag = useRef(null);
  const markup = useMemo(() => engine.geometryMarkup(scene, view, 'preview'), [engine, scene, view]);

  const insert = () => {
    const { x, y, width, height } = group.current.getBBox();
    const box = [x - PADDING, y - PADDING, width + PADDING * 2, height + PADDING * 2].map(Math.round);
    const id = `f${Date.now().toString(36)}`;
    onInsert({ markup: engine.geometryMarkup(scene, view, id), box }, engine.geometrySize(box, maxWidth));
  };
  const turn = event => {
    if (!drag.current) return;
    const [x, y] = drag.current;
    drag.current = [event.clientX, event.clientY];
    setView(current => ({ yaw: current.yaw - (event.clientX - x) * 0.009, pitch: Math.max(-1.5, Math.min(1.5, current.pitch + (event.clientY - y) * 0.009)) }));
  };
  const turning = figure.is3D ? {
    onPointerDown: event => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = [event.clientX, event.clientY]; },
    onPointerMove: turn, onPointerUp: () => { drag.current = null; }, onPointerCancel: () => { drag.current = null; },
  } : {};

  return <>
    <svg viewBox="0 0 800 600" role="img" aria-label={figure.steps.join('. ')} className={`figure-preview ${figure.is3D ? 'is-3d' : ''}`} {...turning}>
      <g ref={group} dangerouslySetInnerHTML={{ __html: markup }} />
    </svg>
    {figure.is3D && <p className="figure-note mb-2">Kéo hình để xoay, rồi chèn ở góc nhìn đang chọn.</p>}
    {figure.warnings.length > 0 && <div className="figure-warnings" role="status">{figure.warnings.map(warning => <p key={warning}>{warning}</p>)}</div>}
    <button type="button" onClick={insert} className="ink-print w-full justify-center">Chèn dưới câu hỏi</button>
  </>;
}

// Shows the suggested figure of one question; the page only changes when it is inserted.
export default function FigurePanel({ question, maxWidth, canRedraw, onInsert, onClose }) {
  const [state, setState] = useState({ status: 'loading' });
  const request = useRef(null);

  useEffect(() => {
    let active = true;
    loadEngine().then(engine => {
      if (!active) return;
      const compiled = engine.geometryOf(question.text);
      setState(compiled ? { status: 'drawn', engine, compiled } : { status: 'unknown' });
    }).catch(() => { if (active) setState({ status: 'unknown' }); });
    return () => { active = false; request.current?.abort(); };
  }, [question.text]);

  // Gemini takes about 20 seconds, so it is only asked when the reader wants it.
  const askAi = redraw => {
    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'asking' });
    api.post('/figures', { question: question.text, redraw }, { signal: controller.signal, timeout: 120000 })
      .then(({ data }) => setState(data.figure ? { status: 'ready', figure: data.figure } : { status: 'none' }))
      .catch(error => { if (!controller.signal.aborted) setState({ status: 'error', message: error.response?.data?.message || 'Chưa tạo được hình. Kiểm tra mạng rồi thử lại.' }); });
  };

  const size = state.figure && figureSize(state.figure, 320);
  const askButton = label => <button type="button" onClick={() => askAi(false)} className="ink-choice mt-1 w-full justify-center">{label}</button>;

  return (
    <aside className="figure-panel print:hidden" role="dialog" aria-label={`Hình gợi ý ${question.label}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Hình gợi ý · {question.label}</h2>
        <button type="button" onClick={onClose} aria-label="Đóng" title="Đóng (Esc)" className="ink-button"><LuX /></button>
      </div>
      {['loading', 'asking'].includes(state.status) && <div role="status" className="py-6 text-center text-sm">
        <span className="mx-auto mb-3 block h-7 w-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600 motion-reduce:animate-none" />
        {state.status === 'asking' ? 'AI đang dựng hình, có thể mất khoảng 20–30 giây.' : 'Đang dựng hình…'}
      </div>}
      {state.status === 'drawn' && <>
        <GeometryPreview engine={state.engine} compiled={state.compiled} maxWidth={maxWidth} onInsert={onInsert} />
        {state.compiled.figure.warnings.length > 0 && askButton('Hình chưa đủ? Nhờ AI dựng')}
      </>}
      {state.status === 'unknown' && <><p className="py-3 text-sm">Phần mô phỏng chưa dựng được hình cho câu này.</p>{askButton('Nhờ AI dựng hình (khoảng 20 giây)')}</>}
      {state.status === 'none' && <p className="py-4 text-sm">Câu này không cần hình vẽ.</p>}
      {state.status === 'error' && <div role="alert" className="pt-3 text-sm"><p>{state.message}</p>{askButton('Thử lại')}</div>}
      {state.status === 'ready' && <>
        <svg viewBox={`0 0 ${size.w} ${size.h}`} role="img" aria-label={`Hình vẽ minh họa ${question.label}`} className="figure-preview"><FigureDrawing data={state.figure} w={size.w} h={size.h} /></svg>
        <p className="figure-note mb-3">Hình do AI dựng theo đề, hãy đối chiếu lại với đề bài.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onInsert(state.figure, figureSize(state.figure, maxWidth))} className="ink-print flex-1 justify-center">Chèn dưới câu hỏi</button>
          {canRedraw && <button type="button" onClick={() => askAi(true)} title="Vẽ lại hình khác" className="ink-choice"><LuRefreshCw /> Vẽ lại</button>}
        </div>
      </>}
    </aside>
  );
}
