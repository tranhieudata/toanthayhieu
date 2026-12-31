import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import toast from 'react-hot-toast';
import { LuCopy, LuNetwork, LuPalette, LuSparkles, LuTrash2 } from 'react-icons/lu';
import BackwardPanel from './BackwardPanel';
import FigurePanel from './FigurePanel';
import InkItem from './InkItem';
import InkToolbar from './InkToolbar';
import { contentBlocks, questionAround } from '../../utils/printQuestion';
import {
  EMPTY_INK, HIGHLIGHTER_SCALE, addSpace, boundsOf, eraseAt, hitItem, inkReducer, itemBounds, itemsInLasso, moveItem, newId, readInk, recognizeShape,
  scaleItem, shapePath, strokePath, writeInk,
} from '../../utils/ink';
import '../../styles/ink.css';

const SURFACE_TOOLS = ['pen', 'highlighter', 'eraser', 'shape', 'lasso'];
const PREFS_KEY = 'print-ink-prefs';
const DEFAULT_PREFS = { color: '#2563eb', markerColor: '#facc15', size: 2, shape: 'line', wholeStroke: false, finger: false };
const ERASER_RADIUS = 11;
const HOLD_MS = 550;
const PALM_MS = 400;
const SPACE_HEIGHT = 120;
const PAPER_WIDTH = 688; // A4 without the 14mm margins of @page, in CSS pixels.
const HOLDS_NO_DRAWING = ['TABLE', 'IMG', 'UL', 'OL', 'HR'];

function readPrefs() {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY)) }; } catch { return DEFAULT_PREFS; }
}

const loadInk = (key, storage) => ({ key, past: [], present: readInk(key, storage), future: [] });

// A page to write on, with its toolbar. Finished items are SVG, so they stay sharp on paper
// and cost no memory on long pages; only the stroke under the pen is drawn on a canvas the
// size of the screen. The questions are the children of [data-ink-content] inside the page.
// - storageKey: what is written belongs to this key; it may change while the board is open (slides)
// - frame: puts the page inside other elements, e.g. a scrolling one marked [data-ink-scroll]
// - fixedWidth: keeps the width of the page once it is written on, for text that would reflow
export default function InkBoard({
  storageKey, storage = 'localStorage', className = '', pageClassName = '', flatToolbar = false, fixedWidth = true, frame: inFrame = page => page,
  isPrinting = false, onPrint, canRedraw = false, children,
}) {
  const pageRef = useRef(null);
  const surfaceRef = useRef(null);
  const canvasRef = useRef(null);
  const [history, dispatch] = useReducer(inkReducer, storageKey, key => loadInk(key, storage));
  const [draft, setDraft] = useState(null);
  const [tool, setTool] = useState('view');
  const [prefs, setPrefs] = useState(readPrefs);
  const [selectedIds, setSelectedIds] = useState([]);
  const [picked, setPicked] = useState(null); // question under the selected text
  const [question, setQuestion] = useState(null); // question shown in the figure panel
  const [problem, setProblem] = useState(null); // question shown as a backward-reasoning map
  if (history.key !== storageKey) {
    dispatch({ type: 'load', key: storageKey, ink: readInk(storageKey, storage) });
    setDraft(null); setSelectedIds([]); setPicked(null); setQuestion(null); setProblem(null);
  }
  const ink = history.present;
  const items = draft || ink.items;
  const hasInk = ink.items.length > 0 || Object.keys(ink.spaces).length > 0;
  const surfaceActive = SURFACE_TOOLS.includes(tool);
  const selection = useMemo(() => boundsOf(items.filter(item => selectedIds.includes(item.id))), [items, selectedIds]);

  // The page keeps the width it was first written at, so turning the iPad does not move the text away.
  const commit = useCallback(next => {
    const written = next.items.length > 0 || Object.keys(next.spaces).length > 0;
    dispatch({ type: 'commit', ink: { ...next, width: written ? next.width || pageRef.current.offsetWidth : 0 } });
  }, []);
  const setItems = nextItems => commit({ ...ink, items: nextItems });

  // Blank room is padding on the question blocks, so it also exists on paper.
  useLayoutEffect(() => {
    contentBlocks(pageRef.current).forEach((block, index) => { block.style.paddingBottom = ink.spaces[index] ? `${ink.spaces[index]}px` : ''; });
  }, [ink.spaces, children]);

  const saveFailed = useRef(false);
  const unsaved = useRef(null);
  const save = useCallback(() => {
    if (!unsaved.current) return;
    const [key, saved] = unsaved.current;
    unsaved.current = null;
    if (writeInk(key, saved, storage) || saveFailed.current) return;
    saveFailed.current = true;
    toast.error('Bộ nhớ trình duyệt đã đầy, nét viết mới sẽ mất khi đóng trang.');
  }, [storage]);
  useEffect(() => {
    if (!history.past.length && !history.future.length) return undefined; // just loaded
    unsaved.current = [history.key, history.present];
    const timer = window.setTimeout(save, 400);
    return () => window.clearTimeout(timer);
  }, [history, save]);
  // Leaving the page or going to another slide does not wait for the timer.
  useEffect(() => {
    window.addEventListener('pagehide', save);
    return () => { window.removeEventListener('pagehide', save); save(); };
  }, [storageKey, save]);

  const changePrefs = change => setPrefs(current => {
    const next = { ...current, ...change };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* the choice still applies to this visit */ }
    return next;
  });
  const openBackward = found => { setProblem(found); setQuestion(null); setPicked(null); window.getSelection()?.removeAllRanges(); };
  const chooseTool = next => {
    // With a question already selected, the button opens its map right away.
    if (next === 'backward' && picked) { openBackward(picked.question); return; }
    setTool(next);
    setPicked(null);
    if (next !== 'lasso') setSelectedIds([]);
    window.getSelection()?.removeAllRanges();
  };
  const undo = () => { setSelectedIds([]); dispatch({ type: 'undo' }); };
  const redo = () => { setSelectedIds([]); dispatch({ type: 'redo' }); };

  const removeSelected = () => { setItems(ink.items.filter(item => !selectedIds.includes(item.id))); setSelectedIds([]); };
  const copySelected = () => {
    const copies = ink.items.filter(item => selectedIds.includes(item.id)).map(item => ({ ...moveItem(item, 18, 18), id: newId() }));
    setItems([...ink.items, ...copies]);
    setSelectedIds(copies.map(item => item.id));
  };
  const recolorSelected = () => setItems(ink.items.map(item => (selectedIds.includes(item.id) && item.type !== 'figure'
    ? { ...item, color: item.tool === 'highlighter' ? prefs.markerColor : prefs.color } : item)));

  useEffect(() => {
    const onKeyDown = event => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
      const key = event.key.toLowerCase();
      if (problem) { if (key === 'escape') setProblem(null); return; }
      if ((event.ctrlKey || event.metaKey) && key === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      else if ((event.ctrlKey || event.metaKey) && key === 'y') { event.preventDefault(); redo(); }
      else if (key === 'escape') { if (question) setQuestion(null); else chooseTool('view'); }
      else if ((key === 'delete' || key === 'backspace') && selectedIds.length) { event.preventDefault(); removeSelected(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  const scroller = () => pageRef.current.closest('[data-ink-scroll]') || window;

  // ---- Drawing. Pointer events run outside React; only finished work enters its state.
  const live = useRef(null);
  const frame = useRef(0);
  const lastPenAt = useRef(0);
  const holdTimer = useRef(0);
  const pan = useRef(null);
  const current = useRef({});
  current.current = { ink, tool, prefs, selectedIds, selection };

  const clearCanvas = () => {
    const canvas = canvasRef.current, context = canvas?.getContext('2d');
    if (!context) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
  };

  const drawLive = () => {
    frame.current = 0;
    clearCanvas();
    const stroke = live.current, context = canvasRef.current?.getContext('2d');
    if (!stroke || !context) return;
    const scale = canvasRef.current.width / window.innerWidth;
    context.setTransform(scale, 0, 0, scale, stroke.left * scale, stroke.top * scale);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const color = stroke.item?.color === 'currentColor' ? getComputedStyle(pageRef.current).color : stroke.item?.color;
    if (stroke.mode === 'erase') {
      const [x, y] = stroke.at;
      context.beginPath(); context.arc(x, y, ERASER_RADIUS, 0, Math.PI * 2);
      context.fillStyle = '#94a3b833'; context.fill(); context.strokeStyle = '#64748b'; context.lineWidth = 1; context.stroke();
    } else if (stroke.mode === 'lasso') {
      context.beginPath(); stroke.points.forEach(([x, y]) => context.lineTo(x, y));
      context.setLineDash([6, 5]); context.strokeStyle = '#2563eb'; context.lineWidth = 1.5; context.stroke(); context.setLineDash([]);
    } else if (stroke.item?.type === 'shape') {
      context.strokeStyle = color; context.lineWidth = stroke.item.size; context.stroke(new Path2D(shapePath(stroke.item)));
    } else if (stroke.item?.tool === 'highlighter') {
      context.globalAlpha = 0.35; context.strokeStyle = color; context.lineWidth = stroke.item.size * HIGHLIGHTER_SCALE;
      context.stroke(new Path2D(strokePath(stroke.item))); context.globalAlpha = 1;
    } else if (stroke.item) {
      // A few points ahead of the pencil hide the delay of the screen.
      const item = stroke.ahead?.length ? { ...stroke.item, points: [...stroke.item.points, ...stroke.ahead] } : stroke.item;
      context.fillStyle = color; context.fill(new Path2D(strokePath(item)));
    }
  };
  const requestDraw = () => { if (!frame.current) frame.current = requestAnimationFrame(drawLive); };

  const pointOf = (event, stroke) => [
    Math.round((event.clientX - stroke.left) * 10) / 10, Math.round((event.clientY - stroke.top) * 10) / 10, Math.round((event.pressure || 0.5) * 100) / 100,
  ];

  const nearHandle = (box, x, y) => box && Math.hypot(x - box.x - box.w - 8, y - box.y - box.h - 8) < 20;
  const insideBox = (box, x, y) => box && x > box.x - 10 && x < box.x + box.w + 10 && y > box.y - 10 && y < box.y + box.h + 10;

  const cancelLive = () => { window.clearTimeout(holdTimer.current); live.current = null; setDraft(null); requestDraw(); };

  const startHold = stroke => {
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      if (live.current !== stroke || stroke.item?.type !== 'stroke' || stroke.item.tool !== 'pen') return;
      const shape = recognizeShape(stroke.item.points);
      if (!shape) return;
      stroke.item = { id: stroke.item.id, type: 'shape', color: stroke.item.color, size: stroke.item.size, ...shape };
      stroke.snapped = shape.shape;
      stroke.ahead = null;
      requestDraw();
    }, HOLD_MS);
  };

  const handlers = {
    down(event) {
      const { ink: page, tool: active, prefs: options, selection: box } = current.current;
      if (live.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
      const { left, top } = pageRef.current.getBoundingClientRect();
      const stroke = { id: event.pointerId, type: event.pointerType, left, top };
      const point = pointOf(event, stroke), [x, y] = point;
      const grabs = active === 'lasso' && (nearHandle(box, x, y) || insideBox(box, x, y));
      // A finger scrolls the page unless it is allowed to draw or holds what is selected.
      if (event.pointerType === 'touch' && !options.finger && !grabs) return;
      if (event.pointerType === 'pen') { lastPenAt.current = Date.now(); if (options.finger) changePrefs({ finger: false }); }
      const eraserEnd = (event.buttons & 32) === 32;
      if (eraserEnd || active === 'eraser') Object.assign(stroke, { mode: 'erase', at: point, items: page.items });
      else if (grabs) Object.assign(stroke, { mode: nearHandle(box, x, y) ? 'scale' : 'move', start: point, box, items: page.items });
      else if (active === 'lasso') Object.assign(stroke, { mode: 'lasso', points: [point] });
      else if (active === 'shape') stroke.item = { id: newId(), type: 'shape', shape: options.shape, color: options.color, size: options.size, x1: x, y1: y, x2: x, y2: y };
      else stroke.item = { id: newId(), type: 'stroke', tool: active, color: active === 'highlighter' ? options.markerColor : options.color, size: options.size, pressure: event.pointerType === 'pen', points: [point] };
      live.current = stroke;
      event.preventDefault();
      surfaceRef.current.setPointerCapture?.(event.pointerId);
      if (stroke.mode === 'erase') handlers.erase(stroke, point);
      else startHold(stroke);
      requestDraw();
    },
    erase(stroke, point) {
      const [fromX, fromY] = stroke.at, [x, y] = point;
      const steps = Math.max(1, Math.ceil(Math.hypot(x - fromX, y - fromY) / (ERASER_RADIUS * 0.8)));
      let next = stroke.items;
      for (let step = 1; step <= steps; step += 1) next = eraseAt(next, fromX + (x - fromX) * step / steps, fromY + (y - fromY) * step / steps, ERASER_RADIUS, current.current.prefs.wholeStroke);
      stroke.at = point;
      if (next !== stroke.items) { stroke.items = next; stroke.changed = true; setDraft(next); }
    },
    move(event) {
      const stroke = live.current;
      if (!stroke || stroke.id !== event.pointerId) return;
      event.preventDefault();
      if (stroke.type === 'pen') lastPenAt.current = Date.now();
      const point = pointOf(event, stroke), [x, y] = point;
      const { item } = stroke;
      if (stroke.mode === 'erase') handlers.erase(stroke, point);
      else if (stroke.mode === 'move' || stroke.mode === 'scale') {
        const ids = current.current.selectedIds, { box, start } = stroke;
        const size = Math.max(box.w, box.h, 1);
        const scale = Math.max(0.3, Math.min(4, 1 + (box.w >= box.h ? x - start[0] : y - start[1]) / size));
        stroke.changed = true;
        stroke.result = stroke.items.map(entry => (!ids.includes(entry.id) ? entry
          : stroke.mode === 'move' ? moveItem(entry, x - start[0], y - start[1]) : scaleItem(entry, box.x, box.y, scale)));
        setDraft(stroke.result);
      } else if (stroke.mode === 'lasso') stroke.points.push(point);
      else if (item.type === 'shape') {
        if (stroke.snapped !== 'ellipse') stroke.item = { ...item, x2: x, y2: y };
      } else {
        const samples = event.getCoalescedEvents?.() || [];
        const points = item.points;
        for (const sample of samples.length ? samples : [event]) {
          const next = pointOf(sample, stroke), last = points.at(-1);
          if (Math.hypot(next[0] - last[0], next[1] - last[1]) >= 0.6) points.push(next);
        }
        stroke.ahead = (event.getPredictedEvents?.() || []).slice(0, 2).map(sample => pointOf(sample, stroke));
        const [hx, hy] = stroke.held || points[0];
        if (Math.hypot(x - hx, y - hy) > 4) { stroke.held = [x, y]; startHold(stroke); }
      }
      requestDraw();
    },
    up(event) {
      const stroke = live.current;
      if (!stroke || stroke.id !== event.pointerId) return;
      window.clearTimeout(holdTimer.current);
      if (stroke.type === 'pen') lastPenAt.current = Date.now();
      // The browser takes a finger back when it starts to scroll; a pencil keeps its stroke.
      if (event.type === 'pointercancel' && stroke.type === 'touch') { cancelLive(); return; }
      live.current = null;
      const { ink: page } = current.current;
      if (stroke.mode === 'lasso') {
        const box = boundsOf([{ type: 'stroke', points: stroke.points }]);
        const [x, y] = stroke.points[0];
        const chosen = Math.max(box.w, box.h) < 8 ? [[...page.items].reverse().find(item => hitItem(item, x, y, 10))].filter(Boolean) : itemsInLasso(page.items, stroke.points);
        setSelectedIds(chosen.map(item => item.id));
      } else if (stroke.mode) {
        // The draft and the saved items change in one render, so nothing jumps back.
        flushSync(() => { if (stroke.changed) commit({ ...page, items: stroke.result || stroke.items }); setDraft(null); });
      } else {
        const { item } = stroke;
        const tiny = item.type === 'shape' && Math.hypot(item.x2 - item.x1, item.y2 - item.y1) < 5;
        if (!tiny) flushSync(() => commit({ ...page, items: [...page.items, item] }));
      }
      requestDraw();
    },
    // Runs after "down": stops the page from scrolling under a pencil or a resting palm.
    touchStart(event) {
      const { prefs: options } = current.current;
      const stylus = [...event.changedTouches].some(touch => touch.touchType === 'stylus');
      const palm = Date.now() - lastPenAt.current < PALM_MS;
      if (options.finger && event.touches.length === 2 && !stylus && !palm) {
        if (live.current?.type === 'touch') cancelLive();
        pan.current = [...event.touches].reduce((sum, touch) => [sum[0] + touch.clientX / 2, sum[1] + touch.clientY / 2], [0, 0]);
        event.preventDefault();
        return;
      }
      if (live.current || stylus || palm) event.preventDefault();
    },
    touchMove(event) {
      if (pan.current && event.touches.length === 2) {
        const next = [...event.touches].reduce((sum, touch) => [sum[0] + touch.clientX / 2, sum[1] + touch.clientY / 2], [0, 0]);
        scroller().scrollBy(pan.current[0] - next[0], pan.current[1] - next[1]);
        pan.current = next;
        event.preventDefault();
      } else if (live.current) event.preventDefault();
    },
    touchEnd(event) { if (event.touches.length < 2) pan.current = null; },
  };
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const surface = surfaceRef.current;
    const call = name => event => handlersRef.current[name](event);
    const listeners = [
      ['pointerdown', call('down')], ['pointermove', call('move')], ['pointerup', call('up')], ['pointercancel', call('up')],
      ['touchstart', call('touchStart')], ['touchmove', call('touchMove')], ['touchend', call('touchEnd')], ['touchcancel', call('touchEnd')],
      ['contextmenu', event => event.preventDefault()],
    ];
    listeners.forEach(([name, listener]) => surface.addEventListener(name, listener, { passive: false }));
    const resize = () => {
      const canvas = canvasRef.current, scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(window.innerWidth * scale);
      canvas.height = Math.round(window.innerHeight * scale);
    };
    resize();
    window.addEventListener('resize', resize);
    return () => {
      listeners.forEach(([name, listener]) => surface.removeEventListener(name, listener));
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.clearTimeout(holdTimer.current);
    };
  }, []);

  // ---- Suggested figures
  useEffect(() => {
    if (tool !== 'view') return undefined;
    let timer = 0;
    const check = () => {
      const selected = window.getSelection();
      const range = selected?.rangeCount && !selected.isCollapsed ? selected.getRangeAt(0) : null;
      if (!range || !pageRef.current.contains(range.commonAncestorContainer) || selected.toString().trim().length < 3) { setPicked(null); return; }
      const found = questionAround(pageRef.current, range.startContainer, range.endContainer);
      const box = range.getBoundingClientRect(), page = pageRef.current.getBoundingClientRect();
      const half = page.width < 420 ? 110 : 190; // the two buttons stand on one line when there is room
      setPicked(found && { question: found, stacked: page.width < 420, x: Math.max(half, Math.min(page.width - half, box.left + box.width / 2 - page.left)), y: box.bottom - page.top + 12 });
    };
    const onChange = () => { window.clearTimeout(timer); timer = window.setTimeout(check, 250); };
    document.addEventListener('selectionchange', onChange);
    return () => { window.clearTimeout(timer); document.removeEventListener('selectionchange', onChange); };
  }, [tool]);

  const openFigure = found => { setQuestion(found); setPicked(null); window.getSelection()?.removeAllRanges(); };

  const blockBottom = block => block.getBoundingClientRect().bottom - pageRef.current.getBoundingClientRect().top;

  const handlePageClick = event => {
    if (!['space', 'figure', 'backward'].includes(tool)) return;
    const found = questionAround(pageRef.current, event.target);
    if (!found) return;
    event.preventDefault();
    if (tool === 'figure') openFigure(found);
    else if (tool === 'backward') openBackward(found);
    else commit(addSpace(ink, found.blockIndex, blockBottom(found.lastBlock) - 4, SPACE_HEIGHT));
  };

  const insertFigure = (data, { w, h }) => {
    const pageWidth = pageRef.current.offsetWidth, bottom = blockBottom(question.lastBlock);
    const next = addSpace(ink, question.blockIndex, bottom - 4, h + 20);
    const item = { id: newId(), type: 'figure', x: Math.round((pageWidth - w) / 2), y: Math.round(bottom + 8), w, h, data };
    commit({ ...next, items: [...next.items, item] });
    setQuestion(null);
    setTool('lasso');
    setSelectedIds([item.id]);
    requestAnimationFrame(() => {
      const top = pageRef.current.getBoundingClientRect().top + item.y;
      const frameTop = pageRef.current.closest('[data-ink-scroll]')?.getBoundingClientRect();
      const [low, high] = frameTop ? [frameTop.top, frameTop.bottom] : [180, window.innerHeight];
      if (top < low || top + h > high) scroller().scrollBy({ top: top - low - 20, behavior: 'smooth' });
    });
  };

  // With a finger, a tap still selects a figure although dragging scrolls the page.
  const handleSurfaceClick = event => {
    if (tool !== 'lasso' || prefs.finger || event.nativeEvent.pointerType === 'pen' || event.nativeEvent.pointerType === 'mouse') return;
    const page = pageRef.current.getBoundingClientRect();
    const hit = [...ink.items].reverse().find(item => hitItem(item, event.clientX - page.left, event.clientY - page.top, 12));
    if (hit) setSelectedIds([hit.id]); else if (!insideBox(selection, event.clientX - page.left, event.clientY - page.top)) setSelectedIds([]);
  };

  // ---- Printing. Each item is copied into the block it was written on, so that it moves
  // with that block when the text is split over sheets of paper.
  const printable = Boolean(onPrint);
  useEffect(() => {
    if (!printable) return undefined;
    const removeCopies = () => pageRef.current?.querySelectorAll('.ink-paper').forEach(copy => copy.remove());
    const placeCopies = () => {
      removeCopies();
      const page = pageRef.current, origin = page.getBoundingClientRect();
      page.style.setProperty('--print-zoom', Math.min(1, PAPER_WIDTH / page.offsetWidth));
      const blocks = [page.querySelector('[data-print-header]'), ...contentBlocks(page)].filter(block => block && !HOLDS_NO_DRAWING.includes(block.tagName))
        .map(block => { const box = block.getBoundingClientRect(); return { block, x: box.left - origin.left, y: box.top - origin.top }; });
      const layers = new Map();
      for (const item of current.current.ink.items) {
        const drawn = surfaceRef.current.querySelector(`[data-ink-item="${item.id}"]`);
        const box = itemBounds(item), middle = box.y + Math.min(box.h / 2, 40);
        const home = blocks.findLast(({ y }) => y <= middle) || blocks[0];
        if (!drawn || !home) continue;
        if (!layers.has(home)) {
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('class', 'ink-paper');
          const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          group.setAttribute('transform', `translate(${-home.x} ${-home.y})`);
          svg.append(group);
          home.block.append(svg);
          layers.set(home, group);
        }
        layers.get(home).append(drawn.cloneNode(true));
      }
    };
    window.addEventListener('beforeprint', placeCopies);
    window.addEventListener('afterprint', removeCopies);
    return () => { window.removeEventListener('beforeprint', placeCopies); window.removeEventListener('afterprint', removeCopies); removeCopies(); };
  }, [printable]);

  const menuStyle = selection && { left: Math.max(80, selection.x + selection.w / 2), top: selection.y > 70 ? selection.y - 62 : selection.y + selection.h + 24 };
  const onlyFigures = items.filter(item => selectedIds.includes(item.id)).every(item => item.type === 'figure');

  const toolbar = <InkToolbar tool={tool} prefs={prefs} onTool={chooseTool} onPrefs={changePrefs} canUndo={history.past.length > 0} canRedo={history.future.length > 0}
        onUndo={undo} onRedo={redo} isEmpty={!hasInk} onClear={() => { setSelectedIds([]); commit(EMPTY_INK); }} onPrint={onPrint} flat={flatToolbar} />;

  return (
    <div className={`ink-board ${className} ${tool !== 'view' ? 'is-marking' : ''}`}>
      {!isPrinting && (flatToolbar ? <div className="ink-toolbar-frame">{toolbar}</div> : toolbar)}
      {inFrame(<div ref={pageRef} onClick={handlePageClick} style={fixedWidth && hasInk && ink.width ? { width: ink.width, maxWidth: 'none' } : undefined}
        className={`ink-page ${pageClassName} ${hasInk ? 'has-ink' : ''} ${['space', 'figure', 'backward'].includes(tool) ? 'is-picking' : ''}`}>
        {children}
        <div ref={surfaceRef} onClick={handleSurfaceClick} className={`ink-surface ${surfaceActive ? `is-active is-${tool}` : ''}`}>
          <svg className="ink-items" aria-hidden="true">
            {items.map(item => <InkItem key={item.id} item={item} />)}
            {selection && <g className="print:hidden">
              <rect x={selection.x - 8} y={selection.y - 8} width={selection.w + 16} height={selection.h + 16} rx="6" fill="none" stroke="#2563eb" strokeWidth="1.5" strokeDasharray="6 4" />
              <circle cx={selection.x + selection.w + 8} cy={selection.y + selection.h + 8} r="8" fill="#2563eb" stroke="#fff" strokeWidth="2" />
            </g>}
          </svg>
        </div>
        {selection && !draft && <div className="ink-menu print:hidden" style={menuStyle}>
          <button type="button" onClick={copySelected} title="Nhân đôi" aria-label="Nhân đôi" className="ink-button"><LuCopy /></button>
          {!onlyFigures && <button type="button" onClick={recolorSelected} title="Đổi sang màu bút đang chọn" aria-label="Đổi sang màu bút đang chọn" className="ink-button"><LuPalette /></button>}
          <button type="button" onClick={removeSelected} title="Xóa phần đã chọn" aria-label="Xóa phần đã chọn" className="ink-button"><LuTrash2 /></button>
        </div>}
        {picked && <div className={`figure-suggests print:hidden ${picked.stacked ? 'is-stacked' : ''}`} style={{ left: picked.x, top: picked.y }} onPointerDown={event => event.preventDefault()}>
          <button type="button" className="figure-suggest" onClick={() => openFigure(picked.question)}><LuSparkles /> Hiển thị hình gợi ý</button>
          <button type="button" className="figure-suggest" onClick={() => openBackward(picked.question)}><LuNetwork /> Tư duy ngược</button>
        </div>}
      </div>)}
      <canvas ref={canvasRef} className="ink-live print:hidden" aria-hidden="true" />
      {question && !isPrinting && <FigurePanel key={question.text} question={question} maxWidth={pageRef.current.offsetWidth - 32} canRedraw={canRedraw} onInsert={insertFigure} onClose={() => setQuestion(null)} />}
      {problem && !isPrinting && <BackwardPanel key={problem.text} question={problem} canRedraw={canRedraw} onClose={() => setProblem(null)} />}
    </div>
  );
}
