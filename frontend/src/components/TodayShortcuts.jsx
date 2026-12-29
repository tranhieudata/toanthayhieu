import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiBookOpen, FiEdit3, FiArrowRight, FiChevronDown, FiChevronUp } from 'react-icons/fi';
import api from '../api/axios';
import { openExamPrintLink } from '../utils/examPrint';
import { todayKey, addDays } from '../utils/weeklyTeachingPlan';
import '../styles/today-shortcuts.css';

function MaterialLink({ item, admin, children }) {
  if (item.type === 'exam') {
    return <button type="button" onClick={() => openExamPrintLink(item.id)}>{children}</button>;
  }
  const to = item.type === 'lesson' ? '/lesson/' + item.id + '?class=' + item.classId
    : admin ? '/admin/homeworks?homeworkId=' + item.id : '/homeworks?homework=' + item.id;
  return <Link to={to}>{children}</Link>;
}

const describe = item => [item.startTime, item.className, item.title].filter(Boolean).join(' · ');

function Shortcut({ label, icon, items, admin, expanded, toggle }) {
  const single = items?.length === 1;
  const detail = !items ? 'Đang tải…' : single ? describe(items[0])
    : items.length ? items.length + ' bài · Chọn bài để mở' : 'Chưa có bài';
  const content = <>
    <span className="today-icon">{icon}</span>
    <span><strong>{label}</strong><small title={detail}>{detail}</small></span>
    {single ? <FiArrowRight /> : items?.length ? (expanded ? <FiChevronUp /> : <FiChevronDown />) : null}
  </>;
  return <div className="today-shortcut">
    {single ? <MaterialLink item={items[0]} admin={admin}>{content}</MaterialLink>
      : <button type="button" disabled={!items?.length} aria-expanded={!!items?.length && expanded} onClick={toggle}>{content}</button>}
    {expanded && items?.length > 1 && <ul>{items.map(item =>
      <li key={[item.classId, item.type, item.id].join(':')}>
        <MaterialLink item={item} admin={admin}><span>{describe(item)}</span><FiArrowRight /></MaterialLink>
      </li>)}</ul>}
  </div>;
}

export default function TodayShortcuts({ admin = false }) {
  const [data, setData] = useState(null);
  const [expanded, setExpanded] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => setReload(n => n + 1);
    const timer = setTimeout(refresh, Date.parse(addDays(todayKey(), 1) + 'T00:00:00+07:00') - Date.now() + 1000);
    setData(null);
    setExpanded('');
    api.get('/teaching-sessions/today', { signal: controller.signal })
      .then(res => { if (!controller.signal.aborted) setData(res.data); })
      .catch(() => { if (!controller.signal.aborted) setData({ error: true }); });
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [reload]);

  if (data?.error) return <p role="alert">Không tải được bài hôm nay. <button type="button" className="underline" onClick={() => setReload(n => n + 1)}>Thử lại</button></p>;
  return <section className="today-shortcuts" aria-label="Bài hôm nay" aria-busy={!data}>
    <Shortcut label="Bài học hôm nay" icon={<FiBookOpen />} items={data?.lessons} admin={admin}
      expanded={expanded === 'lessons'} toggle={() => setExpanded(expanded === 'lessons' ? '' : 'lessons')} />
    <Shortcut label="BTVN hôm nay" icon={<FiEdit3 />} items={data?.homeworks} admin={admin}
      expanded={expanded === 'homeworks'} toggle={() => setExpanded(expanded === 'homeworks' ? '' : 'homeworks')} />
  </section>;
}
