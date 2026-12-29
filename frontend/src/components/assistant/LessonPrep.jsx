import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiCheckSquare, FiCopy, FiRefreshCw, FiZap } from 'react-icons/fi';
import api from '../../api/axios';
import ReviewText from '../ReviewText';
import { Working, copyText, errorText, useDraftPolling } from './shared';
import { dayLabel, prepText, slotKey, withSlotNote } from '../../utils/assistant';
import { teachingSessionLink, weekStartFor } from '../../utils/weeklyTeachingPlan';

function Section({ title, children }) {
  return <section className="border-t border-gray-100 pt-5 first:border-0 first:pt-0"><h3 className="mb-2 font-semibold text-gray-900">{title}</h3>{children}</section>;
}
const Text = ({ children }) => <span className="whitespace-pre-wrap break-words"><ReviewText>{children}</ReviewText></span>;
const Bullets = ({ items }) => <ul className="list-disc space-y-1.5 pl-5 text-gray-700">{items.map((item, index) => <li key={index}><Text>{item}</Text></li>)}</ul>;

function Prep({ prep }) {
  return <div className="space-y-5 text-[15px] leading-relaxed">
    {prep.goals.length > 0 && <Section title="Mục tiêu"><Bullets items={prep.goals} /></Section>}
    <Section title={`Tiến trình ${prep.minutes} phút`}>
      <ol className="divide-y divide-gray-100">
        {prep.timeline.map((item, index) => <li key={index} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 py-2.5">
          <span className="font-semibold tabular-nums text-blue-700">{item.minutes} phút</span>
          <div><p className="font-medium text-gray-900"><Text>{item.title}</Text></p>{item.detail && <p className="mt-0.5 text-gray-600"><Text>{item.detail}</Text></p>}</div>
        </li>)}
      </ol>
    </Section>
    <Section title="Ví dụ">
      <p className="mb-3 text-sm text-amber-800">AI có thể tính sai. Thầy kiểm tra lời giải trước khi dùng.</p>
      <ol className="space-y-4">
        {prep.examples.map((item, index) => <li key={index} className="rounded-lg border border-gray-200 p-3">
          <p className="text-gray-900"><strong>Ví dụ {index + 1}{item.level && ` · ${item.level}`}.</strong> <Text>{item.question}</Text></p>
          {item.solution && <details className="mt-2"><summary className="cursor-pointer py-1 text-sm font-medium text-blue-700">Lời giải</summary><div className="mt-1 text-gray-700"><Text>{item.solution}</Text></div></details>}
        </li>)}
      </ol>
    </Section>
    {prep.mistakes.length > 0 && <Section title="Lỗi hay gặp"><Bullets items={prep.mistakes} /></Section>}
    {prep.questions.length > 0 && <Section title="Câu hỏi gợi mở"><Bullets items={prep.questions} /></Section>}
    {prep.homework.length > 0 && <Section title="Gợi ý giao về nhà"><Bullets items={prep.homework} /></Section>}
  </div>;
}

export default function LessonPrep({ classes, slots, slot, onSelect, onPrepared }) {
  const key = slot ? slotKey(slot) : '';
  const [state, setState] = useState({ key: '', draft: null, error: '' });
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const ready = state.key === key;
  const draft = ready ? state.draft : null;
  const setDraft = useCallback(next => {
    setState(current => current.key === key ? { key, draft: next, error: '' } : current);
    if (next?.status === 'ready') onPrepared(key);
  }, [key, onPrepared]);

  useEffect(() => {
    if (!key) return undefined;
    let active = true;
    const [classId, date, startTime] = key.split('|');
    setRequest('');
    setState({ key: '', draft: null, error: '' });
    api.get('/assistant/prep', { params: { classId, date, startTime } })
      .then(({ data }) => { if (active) setState({ key, draft: data.draft, error: '' }); })
      .catch(error => { if (active) setState({ key, draft: null, error: errorText(error, 'Không tải được bài soạn.') }); });
    return () => { active = false; };
  }, [key, reload]);
  useDraftPolling(draft, setDraft);

  if (!slot) return <p className="card p-6 text-sm text-gray-500">7 ngày tới chưa có buổi dạy nào. Thêm lịch học trong <Link to="/admin/classes" className="text-blue-700 underline">Lớp học</Link>.</p>;

  const running = draft?.status === 'running';
  const prep = draft?.data;
  const write = async () => {
    if (prep && !window.confirm('Soạn lại sẽ thay bài soạn hiện tại của buổi này. Tiếp tục?')) return;
    setBusy(true);
    try {
      const { data } = await api.post('/assistant/prep', { classId: slot.classId, date: slot.date, startTime: slot.startTime, request });
      setDraft(data.draft);
    } catch (error) { toast.error(errorText(error, 'Chưa soạn được bài. Vui lòng thử lại.')); }
    finally { setBusy(false); }
  };
  const addChecklist = async () => {
    setBusy(true);
    try {
      const weekStart = weekStartFor(slot.date);
      const { data } = await api.get('/teaching-sessions/week-plan', { params: { weekStart } });
      await api.put('/teaching-sessions/week-plan', { weekStart, entries: withSlotNote(classes, weekStart, data.entries || [], slot, prep.checklist) });
      toast.success('Đã thêm vào ghi chú của buổi');
    } catch (error) { toast.error(error.response ? errorText(error, 'Không lưu được ghi chú.') : error.message); }
    finally { setBusy(false); }
  };

  return <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
    <nav aria-label="Buổi dạy 7 ngày tới" className="flex gap-2 overflow-x-auto pb-1 lg:max-h-[calc(100vh-16rem)] lg:flex-col lg:overflow-y-auto">
      {slots.map(item => {
        const active = slotKey(item) === key;
        return <button key={slotKey(item)} type="button" aria-current={active ? 'true' : undefined} onClick={() => onSelect(item)}
          className={`w-60 shrink-0 rounded-lg border p-3 text-left text-sm lg:w-auto ${active ? 'border-blue-600 bg-blue-50' : 'border-gray-200 bg-white hover:border-blue-300'}`}>
          <span className="block tabular-nums text-gray-500">{dayLabel(item.date)}, {item.startTime}</span>
          <span className="block font-semibold text-gray-900">{item.className}</span>
          <span className="mt-0.5 line-clamp-2 block text-gray-600">{item.topic}</span>
          {item.prepared && <span className="mt-1 block text-xs font-medium text-emerald-700">Đã có bài soạn</span>}
        </button>;
      })}
    </nav>
    <div className="card min-w-0 p-5">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-gray-900">{slot.className}, {dayLabel(slot.date)} {slot.startTime}–{slot.endTime}</h2>
        <p className="mt-1 text-sm text-gray-600">{slot.topic}</p>
        <Link to={teachingSessionLink({ class: slot.classId, date: slot.date, startTime: slot.startTime })} className="mt-1 inline-block text-sm text-blue-700 hover:underline">Mở buổi dạy</Link>
      </div>
      {!ready ? <p role="status" className="text-sm text-gray-500">Đang tải bài soạn...</p> : state.error
        ? <p className="text-sm text-red-600">{state.error} <button type="button" onClick={() => setReload(value => value + 1)} className="underline">Thử lại</button></p> : <>
        <label className="block text-sm font-medium text-gray-700">Yêu cầu thêm (không bắt buộc)
          <textarea rows={2} maxLength={1000} disabled={running || busy} value={request} onChange={event => setRequest(event.target.value)} placeholder="Ví dụ: lớp còn yếu phần biến đổi, cần 2 bài nâng cao" className="input-field mt-1 font-normal" />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={write} disabled={running || busy} className="btn-primary inline-flex items-center gap-2 text-sm">{prep ? <FiRefreshCw /> : <FiZap />}{prep ? 'Soạn lại' : 'Soạn bài cho buổi này'}</button>
          {prep && <button type="button" onClick={() => copyText(prepText(prep, `${slot.className}, ${dayLabel(slot.date)}: ${prep.content}`))} className="btn-secondary inline-flex items-center gap-2 text-sm"><FiCopy /> Sao chép</button>}
        </div>
        {running && <div className="mt-4"><Working>AI đang soạn, thường mất 1 đến 2 phút. Thầy có thể rời trang rồi quay lại xem.</Working></div>}
        {draft?.status === 'failed' && <p role="alert" className="mt-4 text-sm text-red-600">{draft.error}</p>}
        {prep && <div className={`mt-6 border-t border-gray-100 pt-5 ${running ? 'opacity-50' : ''}`}>
          {prep.content && slot.planned && prep.content !== slot.topic && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Bài soạn này viết cho nội dung “{prep.content}”. Kế hoạch của buổi đã đổi, thầy nên soạn lại.</p>}
          {prep.checklist.length > 0 && <div className="mb-5 rounded-lg bg-blue-50 p-4 text-[15px]">
            <h3 className="mb-2 font-semibold text-gray-900">Cần chuẩn bị trước buổi</h3>
            <Bullets items={prep.checklist} />
            <button type="button" disabled={busy || running} onClick={addChecklist} className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-blue-700 hover:underline disabled:opacity-50"><FiCheckSquare /> Thêm vào ghi chú buổi dạy</button>
          </div>}
          <Prep prep={prep} />
        </div>}
      </>}
    </div>
  </div>;
}
