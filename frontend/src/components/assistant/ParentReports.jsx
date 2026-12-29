import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FiCopy, FiRefreshCw, FiSave, FiZap } from 'react-icons/fi';
import api from '../../api/axios';
import { Working, copyText, errorText, useDraftPolling } from './shared';
import { reportPeriods } from '../../utils/assistant';
import { shortDate, todayKey } from '../../utils/weeklyTeachingPlan';

const GROUP = 'class';
const draftId = draft => draft.student || GROUP;
const score = value => String(Math.round(value * 100) / 100).replace('.', ',');

function Facts({ facts, student }) {
  const sessions = facts.sessions.filter(session => !student?.joinedOn || session.day >= student.joinedOn);
  return <details className="rounded-lg border border-gray-200 p-3 text-sm">
    <summary className="cursor-pointer font-medium text-gray-800">Dữ liệu AI được dùng</summary>
    <div className="mt-2 space-y-2 text-gray-600">
      <p className="font-medium text-gray-700">{sessions.length} buổi đã học</p>
      <ul className="list-disc space-y-1 pl-5">{sessions.map((session, index) => <li key={index}>{shortDate(session.day)}: {session.title}{session.partial && ' (còn học tiếp)'}</li>)}</ul>
      {student && <>
        <p className="font-medium text-gray-700">{student.scores.length ? 'Bài đã chấm' : 'Chưa có bài chấm trong thời gian này'}</p>
        <ul className="list-disc space-y-1 pl-5">{student.scores.map((item, index) => <li key={index}>{shortDate(item.day)} {item.title}: {score(item.score)}/{score(item.max)}</li>)}</ul>
        {facts.tracksHomework && student.missing.length > 0 && <p>Chưa thấy nộp trên web: {student.missing.join('; ')}</p>}
      </>}
    </div>
  </details>;
}

export default function ParentReports({ classes }) {
  const today = todayKey();
  const periods = reportPeriods(today);
  const [classId, setClassId] = useState('');
  const [period, setPeriod] = useState({ from: periods[1].from, to: periods[1].to });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [drafts, setDrafts] = useState({});
  const [edits, setEdits] = useState({});
  const [requests, setRequests] = useState({});
  const [selected, setSelected] = useState(GROUP);
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState(null);
  const activeClass = classId || classes[0]?._id || '';
  const viewKey = `${activeClass}|${period.from}|${period.to}`;
  const view = useRef(viewKey);
  useEffect(() => { view.current = viewKey; return () => { view.current = ''; }; }, [viewKey]);

  useEffect(() => {
    const [cls, from, to] = viewKey.split('|');
    if (!cls || !from || !to || from > to) return undefined;
    let active = true;
    setData(null); setError(''); setDrafts({}); setEdits({}); setRequests({}); setBatch(null); setSelected(GROUP);
    api.get('/assistant/reports', { params: { classId: cls, from, to } })
      .then(response => {
        if (!active) return;
        setData(response.data.facts);
        setDrafts(Object.fromEntries(response.data.drafts.map(draft => [draftId(draft), draft])));
      })
      .catch(err => { if (active) setError(errorText(err, 'Không tải được dữ liệu của lớp.')); });
    return () => { active = false; };
  }, [viewKey, reload]);

  const student = data?.students.find(item => item.id === selected) || null;
  const draft = drafts[selected];
  const running = draft?.status === 'running';
  const saved = draft?.data?.text || '';
  const value = edits[selected] ?? saved;
  const changed = value !== saved;
  const unsaved = Object.entries(edits).some(([id, text]) => text !== (drafts[id]?.data?.text || ''));
  const setDraft = next => { if (next) setDrafts(current => ({ ...current, [draftId(next)]: next })); };
  const clearEdit = id => setEdits(({ [id]: _, ...rest }) => rest);
  useDraftPolling(draft, next => { setDraft(next); });

  const changeView = action => { if ((!unsaved && !batch) || window.confirm(batch ? 'Đang viết báo cáo cho cả lớp. Dừng lại để đổi lớp hoặc thời gian?' : 'Có báo cáo đã sửa nhưng chưa lưu. Bỏ các sửa đổi đó?')) action(); };
  const send = async id => {
    const { data: result } = await api.post('/assistant/reports', { classId: activeClass, ...period, studentId: id === GROUP ? null : id, request: requests[id] || '' });
    return result.draft;
  };
  const write = async () => {
    if (value && !window.confirm('Viết lại sẽ thay nội dung báo cáo hiện tại. Tiếp tục?')) return;
    setBusy(true);
    try { const next = await send(selected); clearEdit(selected); setDraft(next); }
    catch (err) { toast.error(errorText(err, 'Chưa viết được báo cáo. Vui lòng thử lại.')); }
    finally { setBusy(false); }
  };
  const save = async () => {
    const id = selected;
    setBusy(true);
    try { const { data: result } = await api.put(`/assistant/drafts/${draft._id}`, { text: value }); setDraft(result.draft); clearEdit(id); return true; }
    catch (err) { toast.error(errorText(err, 'Không lưu được báo cáo.')); return false; }
    finally { setBusy(false); }
  };

  const hasFacts = item => item.scores.length > 0 || data.sessions.some(session => !item.joinedOn || session.day >= item.joinedOn) || requests[item.id]?.trim();
  const waiting = data ? data.students.filter(item => !drafts[item.id]?.data && drafts[item.id]?.status !== 'running' && hasFacts(item)) : [];
  const writeAll = async () => {
    const queue = waiting.map(item => item.id), total = queue.length, key = viewKey;
    let done = 0, failed = 0, stopped = '';
    const current = () => view.current === key;
    setBatch({ done, total });
    const worker = async () => {
      while (queue.length && !stopped && current()) {
        const id = queue.shift();
        try {
          let next = await send(id);
          if (!current()) return;
          setDraft(next);
          while (next.status === 'running') {
            await new Promise(resolve => setTimeout(resolve, 3000));
            if (!current()) return;
            next = (await api.get(`/assistant/drafts/${next._id}`)).data.draft;
          }
          if (!current()) return;
          setDraft(next);
          if (next.status === 'failed') failed += 1;
        } catch (err) {
          failed += 1;
          if ([429, 503].includes(err.response?.status)) stopped = errorText(err, '');
        }
        done += 1;
        if (current()) setBatch({ done, total });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (!current()) return;
    setBatch(null);
    if (stopped) toast.error(stopped); else if (failed) toast.error(`${failed} báo cáo chưa viết được. Bấm lại để viết tiếp.`); else toast.success(`Đã viết ${done} báo cáo. Thầy đọc lại trước khi gửi.`);
  };

  if (!classes.length) return <p className="card p-6 text-sm text-gray-500">Chưa có lớp học nào.</p>;
  const rows = data ? [{ id: GROUP, name: 'Tin chung cả lớp', average: data.average }, ...data.students] : [];

  return <div className="space-y-5">
    <div className="card flex flex-wrap items-end gap-3 p-4">
      <label className="text-sm font-medium text-gray-700">Lớp
        <select value={activeClass} onChange={event => { const next = event.target.value; changeView(() => setClassId(next)); }} className="input-field mt-1 block min-w-[10rem] font-normal">{classes.map(cls => <option key={cls._id} value={cls._id}>{cls.name}</option>)}</select>
      </label>
      {['from', 'to'].map(field => <label key={field} className="text-sm font-medium text-gray-700">{field === 'from' ? 'Từ ngày' : 'Đến ngày'}
        <input type="date" value={period[field]} max={today} onChange={event => { const next = event.target.value; if (next) changeView(() => setPeriod(current => ({ ...current, [field]: next }))); }} className="input-field mt-1 block font-normal" />
      </label>)}
      <div className="flex flex-wrap gap-2">{periods.map(({ label, from, to }) => {
        const active = from === period.from && to === period.to;
        return <button key={label} type="button" aria-pressed={active} onClick={() => !active && changeView(() => setPeriod({ from, to }))} className={`rounded-lg border px-3 py-2 text-sm ${active ? 'border-blue-600 bg-blue-50 font-medium text-blue-700' : 'border-gray-300 text-gray-600'}`}>{label}</button>;
      })}</div>
    </div>
    {period.from > period.to ? <p className="text-sm text-red-600">Ngày bắt đầu phải trước ngày kết thúc.</p> : error ? <p className="text-sm text-red-600">{error} <button type="button" onClick={() => setReload(current => current + 1)} className="underline">Thử lại</button></p>
      : !data ? <p role="status" className="text-sm text-gray-500">Đang tổng hợp dữ liệu của lớp...</p>
      : <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="card overflow-hidden">
          <div className="border-b border-gray-100 p-3">
            <button type="button" onClick={writeAll} disabled={!waiting.length || Boolean(batch)} className="btn-secondary w-full text-sm disabled:opacity-50">
              {batch ? `Đang viết ${batch.done}/${batch.total}...` : waiting.length ? `Viết cho ${waiting.length} em chưa có báo cáo` : 'Không còn em nào cần viết'}
            </button>
          </div>
          <ul className="max-h-72 divide-y divide-gray-100 overflow-y-auto lg:max-h-[calc(100vh-24rem)]">
            {rows.map(item => {
              const itemDraft = drafts[item.id];
              const status = itemDraft?.status === 'running' ? ['Đang viết', 'text-blue-700'] : itemDraft?.status === 'failed' ? ['Lỗi', 'text-red-600'] : itemDraft?.data ? ['Đã có', 'text-emerald-700'] : null;
              return <li key={item.id}><button type="button" aria-current={selected === item.id ? 'true' : undefined} onClick={() => setSelected(item.id)} className={`flex w-full items-center gap-3 px-4 py-3 text-left text-sm ${selected === item.id ? 'bg-blue-50' : 'hover:bg-gray-50'}`}>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium text-gray-900">{item.name}</span>
                  <span className="block tabular-nums text-gray-500">{item.average == null ? 'Chưa có điểm' : `Trung bình ${score(item.average)}`}{data.tracksHomework && item.missing?.length > 0 && `, thiếu ${item.missing.length} bài`}</span></span>
                {status && <span className={`shrink-0 text-xs font-medium ${status[1]}`}>{status[0]}</span>}
              </button></li>;
            })}
          </ul>
        </div>
        <div className="card min-w-0 space-y-4 p-5">
          <h2 className="text-lg font-semibold text-gray-900">{student ? `Báo cáo phụ huynh em ${student.name}` : `Tin chung gửi phụ huynh ${data.className}`}</h2>
          <Facts key={selected} facts={data} student={student} />
          <label className="block text-sm font-medium text-gray-700">Ý của thầy (không bắt buộc)
            <textarea rows={2} maxLength={1500} disabled={running} value={requests[selected] || ''} onChange={event => { const next = event.target.value; setRequests(current => ({ ...current, [selected]: next })); }} placeholder="Ví dụ: em chăm phát biểu, cần cẩn thận khi chuyển vế" className="input-field mt-1 font-normal" />
          </label>
          <button type="button" onClick={write} disabled={busy || running} className="btn-primary inline-flex items-center gap-2 text-sm">{value ? <FiRefreshCw /> : <FiZap />}{value ? 'Viết lại' : 'Viết báo cáo'}</button>
          {running && <Working>AI đang viết, có thể mất 1 đến 2 phút. Thầy có thể xem em khác trong lúc chờ.</Working>}
          {draft?.status === 'failed' && <p role="alert" className="text-sm text-red-600">{draft.error}</p>}
          {saved && !running && <>
            {draft.data.check?.length > 0 && !changed && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Các số sau không có trong dữ liệu, thầy kiểm tra lại: {draft.data.check.join(', ')}.</p>}
            <label className="block text-sm font-medium text-gray-700">Nội dung gửi phụ huynh
              <textarea rows={14} maxLength={5000} value={value} onChange={event => { const next = event.target.value; setEdits(current => ({ ...current, [selected]: next })); }} className="input-field mt-1 text-[15px] font-normal leading-relaxed" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || !value.trim()} onClick={async () => { await copyText(value); if (changed) await save(); }} className="btn-primary inline-flex items-center gap-2 text-sm"><FiCopy /> Sao chép để gửi</button>
              <button type="button" disabled={busy || !changed || !value.trim()} onClick={async () => { if (await save()) toast.success('Đã lưu báo cáo'); }} className="btn-secondary inline-flex items-center gap-2 text-sm disabled:opacity-50"><FiSave /> Lưu sửa đổi</button>
            </div>
          </>}
        </div>
      </div>}
  </div>;
}
