import { useCallback, useEffect, useRef, useState } from 'react';
import { LuCheck, LuChevronDown, LuImageOff, LuImagePlus, LuRefreshCw, LuTarget, LuX } from 'react-icons/lu';
import api from '../../api/axios';
import ReviewText from '../ReviewText';
import { FigureSuggestion } from './FigurePanel';
import { branchPaths, toggleBranch } from '../../utils/backwardMap';
import '../../styles/backward-map.css';

function Node({ node, path, open, onToggle }) {
  const isGoal = !path.includes('.'), isOpen = open.has(path);
  return <li>
    <div className={`backward-node ${isGoal ? 'is-goal' : node.needs ? '' : 'is-known'}`}>
      {isGoal && <small><LuTarget aria-hidden="true" /> Đích đến</small>}
      <p><ReviewText>{node.text}</ReviewText></p>
      {node.needs ? <button type="button" aria-expanded={isOpen} onClick={() => onToggle(path)}>
        {isOpen ? 'Thu lại' : 'Muốn vậy cần gì?'} <LuChevronDown aria-hidden="true" />
      </button> : <small><LuCheck aria-hidden="true" /> {node.from}</small>}
    </div>
    {isOpen && <>
      {node.why && <p className="backward-why"><ReviewText>{node.why}</ReviewText></p>}
      <ul>{node.needs.map((need, index) => <Node key={index} node={need} path={`${path}.${index}`} open={open} onToggle={onToggle} />)}</ul>
    </>}
  </li>;
}

// Backward reasoning for one question: from what is asked down to what is given. The branches
// start closed, so that the reader thinks before seeing what each step needs.
export default function BackwardPanel({ question, canRedraw, onClose }) {
  const [state, setState] = useState({ status: 'loading' });
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(() => new Set());
  const [figure, setFigure] = useState(''); // '' until asked for, then 'shown' or 'hidden' so that it is kept
  const request = useRef(null);
  const closeButton = useRef(null);

  const load = useCallback(redraw => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'loading' });
    api.post('/figures/backward', { question: question.text, redraw }, { signal: controller.signal, timeout: 120000 })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setActive(0); setOpen(new Set());
        setState(data.map ? { status: 'ready', goals: data.map.goals } : { status: 'none' });
      })
      .catch(error => { if (!controller.signal.aborted) setState({ status: 'error', message: error.response?.data?.message || 'Chưa lập được sơ đồ. Kiểm tra mạng rồi thử lại.' }); });
  }, [question.text]);
  useEffect(() => { load(false); return () => request.current?.abort(); }, [load]);
  useEffect(() => {
    const before = document.activeElement;
    closeButton.current?.focus();
    return () => before?.focus?.({ preventScroll: true });
  }, []);

  const goal = state.goals?.[active];
  const paths = goal ? branchPaths(goal, String(active)) : [];
  const allOpen = paths.every(path => open.has(path));

  return <div className="backward-overlay print:hidden" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="backward-panel" role="dialog" aria-modal="true" aria-label={`Tư duy ngược ${question.label}`}>
      <header>
        <h2>Tư duy ngược · {question.label}</h2>
        {state.status !== 'none' && <button type="button" aria-pressed={figure === 'shown'} onClick={() => setFigure(figure === 'shown' ? 'hidden' : 'shown')} className="ink-choice backward-figure-button">
          {figure === 'shown' ? <><LuImageOff /> Ẩn hình</> : <><LuImagePlus /> Chèn hình</>}
        </button>}
        <button ref={closeButton} type="button" onClick={onClose} aria-label="Đóng" title="Đóng (Esc)" className="ink-button"><LuX /></button>
      </header>
      <div className="backward-body">
        <div className="backward-question"><ReviewText>{question.text}</ReviewText></div>
        <div className={`backward-columns ${figure === 'shown' ? 'has-figure' : ''}`}>
        {figure && <aside className="backward-figure" hidden={figure !== 'shown'} aria-label="Hình vẽ của bài"><FigureSuggestion question={question} canRedraw={canRedraw} autoAsk /></aside>}
        <div className="backward-main">
        {state.status === 'loading' && <div role="status" className="py-10 text-center text-sm">
          <span className="mx-auto mb-3 block h-7 w-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600 motion-reduce:animate-none" />
          Đang lập sơ đồ. Bài mới có thể mất khoảng nửa phút.
        </div>}
        {state.status === 'none' && <p className="py-6 text-center text-sm">Phần này không phải bài toán cần giải. Hãy bôi đen vào đề bài.</p>}
        {state.status === 'error' && <div role="alert" className="py-6 text-center text-sm"><p>{state.message}</p>
          <button type="button" onClick={() => load(false)} className="ink-choice mt-2">Thử lại</button></div>}
        {goal && <>
          <div className="backward-tools">
            {state.goals.length > 1 && state.goals.map((item, index) => <button key={index} type="button" aria-pressed={index === active} onClick={() => setActive(index)}
              className={`ink-choice ${index === active ? 'is-active' : ''}`}>Ý {item.label || index + 1}</button>)}
            <button type="button" className="ink-choice ml-auto" onClick={() => setOpen(current => {
              const next = new Set(current);
              paths.forEach(path => (allOpen ? next.delete(path) : next.add(path)));
              return next;
            })}>{allOpen ? 'Thu gọn' : 'Mở hết'}</button>
          </div>
          <div className="backward-scroll"><ul className="backward-tree"><Node key={active} node={goal} path={String(active)} open={open} onToggle={path => setOpen(current => toggleBranch(current, path))} /></ul></div>
          <footer>
            <p className="figure-note">{allOpen && 'Khi trình bày, đi từ các ô xanh lá lên đích. '}Sơ đồ do AI lập, hãy đối chiếu lại với đề bài.</p>
            {canRedraw && <button type="button" onClick={() => load(true)} className="ink-choice"><LuRefreshCw /> Lập lại</button>}
          </footer>
        </>}
        </div>
        </div>
      </div>
    </section>
  </div>;
}
