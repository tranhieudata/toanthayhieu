import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import WeeklyTeachingSchedule from '../../components/WeeklyTeachingSchedule';
import AssistantChat from '../../components/assistant/AssistantChat';
import LessonPrep from '../../components/assistant/LessonPrep';
import ParentReports from '../../components/assistant/ParentReports';
import { errorText } from '../../components/assistant/shared';
import { dayLabel, slotKey } from '../../utils/assistant';
import { teachingSessionLink } from '../../utils/weeklyTeachingPlan';

const TABS = [['chat', 'Hỏi trợ lý'], ['plan', 'Kế hoạch tuần'], ['prep', 'Chuẩn bị dạy'], ['report', 'Báo cáo phụ huynh']];

function Todo({ overview, onOpen }) {
  const { events, today, pending, unconfirmed } = overview;
  const empty = events.filter(event => !event.planned);
  const unprepared = events.filter(event => event.planned && !event.prepared);
  const next = events[0];
  const items = [
    empty.length > 0 && <button key="plan" type="button" onClick={() => onOpen({ tab: 'plan' })} className="text-left text-blue-700 hover:underline">{empty.length} buổi trong 7 ngày tới chưa có bài</button>,
    unprepared.length > 0 && <button key="prep" type="button" onClick={() => onOpen({ tab: 'prep', slot: unprepared[0] })} className="text-left text-blue-700 hover:underline">{unprepared.length} buổi đã có bài nhưng chưa soạn</button>,
    pending > 0 && <Link key="grade" to="/admin/exam-grading" className="text-blue-700 hover:underline">{pending} bài nộp chờ chấm</Link>,
    unconfirmed.length > 0 && <Link key="confirm" to={teachingSessionLink({ class: unconfirmed[0].classId, date: unconfirmed[0].date, startTime: unconfirmed[0].startTime })} className="text-blue-700 hover:underline">{unconfirmed.length} buổi đã qua chưa ghi nhận</Link>,
  ].filter(Boolean);
  return <section className="card mb-5 p-4 text-[15px]" aria-label="Việc cần làm">
    <p className="text-gray-900">{next ? <>Buổi tiếp theo: <strong>{next.className}</strong>, {next.date === today ? 'hôm nay' : dayLabel(next.date)} {next.startTime}–{next.endTime}. <span className="text-gray-600">{next.topic}</span></> : '7 ngày tới không có buổi dạy nào.'}</p>
    {items.length > 0 && <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">{items}</div>}
  </section>;
}

export default function AdminAssistant() {
  const [params, setParams] = useSearchParams();
  const [classes, setClasses] = useState([]);
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [messages, setMessages] = useState([]);
  const tab = TABS.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'chat';

  useEffect(() => {
    let active = true;
    setError('');
    Promise.all([api.get('/classes'), api.get('/assistant/overview')])
      .then(([classList, summary]) => {
        if (!active) return;
        setClasses(classList.data.filter(cls => cls.isActive !== false));
        setOverview(summary.data);
      })
      .catch(err => { if (active) setError(errorText(err, 'Không tải được dữ liệu của trợ lý.')); });
    return () => { active = false; };
  }, [reload]);

  const activeTab = useRef(null);
  const loaded = Boolean(overview);
  useEffect(() => { activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [tab, loaded]);

  const open = ({ tab: next, slot }) => setParams({ tab: next, ...(slot ? { classId: slot.classId, date: slot.date, startTime: slot.startTime } : {}) });
  const refresh = useCallback(() => { api.get('/assistant/overview').then(({ data }) => setOverview(data)).catch(() => {}); }, []);
  const markPrepared = useCallback(key => setOverview(current => current && { ...current, events: current.events.map(event => slotKey(event) === key ? { ...event, prepared: true } : event) }), []);
  const wanted = `${params.get('classId')}|${params.get('date')}|${params.get('startTime')}`;
  let slots = overview?.events || [];
  let slot = slots.find(item => slotKey(item) === wanted);
  // A link from "Buổi dạy" may point to a slot outside the next seven days.
  const linked = !slot && params.get('date') && classes.find(cls => cls._id === params.get('classId'));
  if (linked) {
    slot = { classId: linked._id, className: linked.name, date: params.get('date'), startTime: params.get('startTime') || '', topic: params.get('topic') || '', planned: false,
      endTime: params.get('endTime') || '' };
    slots = [slot, ...slots];
  }
  slot ||= slots.find(item => item.planned && !item.prepared) || slots[0];

  return <div className="mx-auto max-w-6xl">
    <h1 className="mb-4 text-2xl font-bold text-gray-900">Trợ lý AI</h1>
    {error ? <p className="card p-5 text-sm text-red-600">{error} <button type="button" onClick={() => setReload(value => value + 1)} className="underline">Thử lại</button></p> : !overview ? <p role="status" className="text-sm text-gray-500">Đang tải...</p> : <>
      <Todo overview={overview} onOpen={open} />
      <div role="tablist" aria-label="Chức năng của trợ lý" className="mb-5 flex gap-1 overflow-x-auto border-b border-gray-200">
        {TABS.map(([id, label]) => <button key={id} type="button" role="tab" ref={tab === id ? activeTab : undefined} aria-selected={tab === id} onClick={() => open({ tab: id })}
          className={`-mb-px shrink-0 border-b-2 px-4 py-3 text-sm font-medium ${tab === id ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-600 hover:text-gray-900'}`}>{label}</button>)}
      </div>
      {tab === 'chat' && <AssistantChat messages={messages} onChange={setMessages} />}
      {tab === 'plan' && <>
        <p className="mb-4 max-w-prose text-sm text-gray-600">Mở “Kế hoạch tuần” rồi bấm “AI gợi ý buổi trống”. Bài được chọn theo tiến độ đã dạy của từng lớp, thầy sửa lại và bấm lưu thì mới áp dụng.</p>
        <WeeklyTeachingSchedule classes={classes} onSaved={refresh} />
      </>}
      {tab === 'prep' && <LessonPrep classes={classes} slots={slots} slot={slot} onSelect={next => open({ tab: 'prep', slot: next })} onPrepared={markPrepared} />}
      {tab === 'report' && <ParentReports classes={classes} />}
    </>}
  </div>;
}
