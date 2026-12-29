import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiCalendar, FiChevronLeft, FiChevronRight, FiEdit2, FiPlus, FiSave, FiX, FiZap } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../api/axios';
import WeeklyContentPicker from './WeeklyContentPicker';
import WeeklyHomeworkPicker from './WeeklyHomeworkPicker';
import useEscape from '../hooks/useEscape';
import { DAYS, addDays, classPlanGroups, entryKey, entryLessonIds, shortDate, teachingSessionLink, todayKey, weekEntries, weekStartFor } from '../utils/weeklyTeachingPlan';
import { applyPlanSuggestions, isOpenEntry, planPayload } from '../utils/assistant';

export default function WeeklyTeachingSchedule({ classes, onSaved }) {
  const [weekStart, setWeekStart] = useState(weekStartFor);
  const [savedEntries, setSavedEntries] = useState([]);
  const [draft, setDraft] = useState([]);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [contentByCourse, setContentByCourse] = useState({});
  const [homeworkOptions, setHomeworkOptions] = useState(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [contentError, setContentError] = useState('');
  const [progress, setProgress] = useState(null);
  const [openKey, setOpenKey] = useState('');
  const [contentReload, setContentReload] = useState(0);
  const [request, setRequest] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [suggested, setSuggested] = useState(null);
  const suggestRun = useRef(0);
  const today = todayKey();
  const entries = useMemo(() => weekEntries(classes, weekStart, savedEntries), [classes, weekStart, savedEntries]);
  const classMap = useMemo(() => Object.fromEntries(classes.map(cls => [cls._id, cls])), [classes]);
  const courseIdsKey = [...new Set(classes.flatMap(cls => (cls.courses || []).map(course => String(course._id || course))))].sort().join(',');

  useEffect(() => {
    if (!editing) {
      setHomeworkOptions(null);
      return;
    }
    let active = true;
    const courseIds = courseIdsKey ? courseIdsKey.split(',') : [];
    setHomeworkOptions(null);
    setLoadingContent(true);
    setContentError('');
    api.get('/teaching-sessions/lesson-progress')
      .then(({ data }) => { if (active) setProgress(data); })
      .catch(() => { if (active) setProgress(null); });
    const homeworkRequest = api.get('/teaching-sessions/homework-options', { params: { courses: courseIdsKey } })
      .then(({ data }) => {
        if (!Array.isArray(data?.exams) || !Array.isArray(data?.homeworks)) return false;
        if (active) setHomeworkOptions(data);
        return true;
      }).catch(() => false);
    Promise.all(courseIds.map(async courseId => {
      const [lessons, exams] = await Promise.allSettled([
        api.get('/lessons', { params: { course: courseId, summary: true } }),
        api.get('/exams', { params: { courseId, summary: true } }),
      ]);
      return { courseId, lessons: lessons.value?.data || [], exams: exams.value?.data || [], failed: lessons.status === 'rejected' || exams.status === 'rejected' };
    }))
      .then(async items => {
        const homeworkLoaded = await homeworkRequest;
        if (!active) return;
        setContentByCourse(Object.fromEntries(items.map(item => [item.courseId, item])));
        if (!homeworkLoaded || items.some(item => item.failed)) setContentError('Một phần danh sách bài học, đề và bài tập chưa tải được.');
      })
      .finally(() => { if (active) setLoadingContent(false); });
    return () => { active = false; };
  }, [editing, courseIdsKey, contentReload]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setSavedEntries([]);
    api.get('/teaching-sessions/week-plan', { params: { weekStart } })
      .then(({ data }) => { if (active) setSavedEntries(data.entries || []); })
      .catch(() => { if (active) setError('Không tải được kế hoạch tuần.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [weekStart, reload]);

  useEffect(() => { if (editing && !loading && !error) setDraft(entries.map(entry => ({ ...entry }))); }, [editing, loading, error, entries]);

  const closeEditor = () => {
    if (saving) return;
    const hasChanges = draft.some(entry => {
      const original = entries.find(item => entryKey(item) === entryKey(entry));
      return entry.topic !== original?.topic || entry.note !== original?.note
        || entryLessonIds(entry).join() !== entryLessonIds(original || {}).join() || (entry.exam || '') !== (original?.exam || '')
        || (entry.homeworkExams ?? 'auto').toString() !== (original?.homeworkExams ?? 'auto').toString()
        || Boolean(entry.isHoliday) !== Boolean(original?.isHoliday);
    });
    if (hasChanges && !window.confirm('Đóng và bỏ các thay đổi chưa lưu?')) return;
    setEditing(false);
  };
  useEscape(editing, closeEditor);
  useEffect(() => {
    if (!editing) setOpenKey('');
    // An answer that arrives after closing or changing week is ignored.
    suggestRun.current += 1;
    setSuggesting(false); setSuggested(null); setRequest('');
  }, [editing, weekStart]);

  const suggest = async () => {
    const run = suggestRun.current += 1;
    setSuggesting(true); setSuggested(null);
    try {
      const { data } = await api.post('/assistant/week-plan', { weekStart, entries: planPayload(draft), request });
      if (suggestRun.current !== run) return;
      const before = draft;
      setDraft(current => applyPlanSuggestions(current, data.slots).entries);
      setSuggested({ before, notices: data.notices || [], count: applyPlanSuggestions(draft, data.slots).filled });
    } catch (err) { if (suggestRun.current === run) toast.error(err.response?.data?.message || 'AI chưa gợi ý được. Vui lòng thử lại.'); }
    finally { if (suggestRun.current === run) setSuggesting(false); }
  };
  const undoSuggestions = () => {
    // Only slots still holding the suggestion go back; the teacher's own changes stay.
    const before = new Map(suggested.before.map(entry => [entryKey(entry), entry]));
    setDraft(current => current.map(entry => entry.suggestion ? before.get(entryKey(entry)) || entry : entry));
    setSuggested(null);
  };

  const savePlan = async () => {
    setSaving(true);
    try {
      const { data } = await api.put('/teaching-sessions/week-plan', { weekStart, entries: planPayload(draft) });
      setSavedEntries(data.entries || []);
      setEditing(false);
      toast.success('Đã lưu kế hoạch và đồng bộ Buổi dạy');
      onSaved?.();
    } catch (err) { toast.error(err.response?.data?.message || 'Không lưu được kế hoạch tuần'); }
    finally { setSaving(false); }
  };

  const updateEntry = (index, field, value) => setDraft(prev => prev.map((entry, i) => i === index ? { ...entry, [field]: value } : entry));
  const plannedCount = draft.filter(entry => entry.isHoliday || entry.lesson || entry.exam || entry.topic?.trim()).length;

  const openCount = draft.filter(entry => entry.date >= today && isOpenEntry(entry)).length;

  return (
    <section className="card mb-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-gray-900"><FiCalendar className="text-blue-500" /> Lịch dạy theo tuần</h2>
          <p className="mt-1 text-xs text-gray-500">{shortDate(weekStart)} – {shortDate(addDays(weekStart, 6))}/{weekStart.slice(0, 4)} · {entries.length} buổi</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setWeekStart(addDays(weekStart, -7))} title="Tuần trước" className="rounded-lg border p-2 text-gray-500"><FiChevronLeft /></button>
          <button type="button" onClick={() => setWeekStart(weekStartFor())} className="rounded-lg border px-3 py-2 text-xs text-gray-600">Tuần này</button>
          <button type="button" onClick={() => setWeekStart(addDays(weekStart, 7))} title="Tuần sau" className="rounded-lg border p-2 text-gray-500"><FiChevronRight /></button>
          <button type="button" disabled={loading || !!error} onClick={() => setEditing(true)} className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 disabled:opacity-50"><FiEdit2 /> Kế hoạch tuần</button>
          <button type="button" disabled={loading || !!error} onClick={() => { setWeekStart(addDays(weekStart, 7)); setEditing(true); }} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"><FiPlus /> Lập kế hoạch tuần sau</button>
        </div>
      </div>
      {loading ? <p className="p-5 text-sm text-gray-400">Đang tải kế hoạch...</p> : error ? <div className="p-5 text-sm text-red-600">{error} <button onClick={() => setReload(value => value + 1)} className="underline">Thử lại</button></div> :
        <div className="max-h-80 overflow-auto p-3">
          <div className="grid min-w-[760px] grid-cols-7 gap-2">
            {DAYS.map((label, index) => {
              const date = addDays(weekStart, index);
              const dayEntries = entries.filter(entry => entry.date === date);
              return <div key={date} className={`rounded-lg border ${date === today ? 'border-blue-200 bg-blue-50/40' : 'border-gray-100 bg-gray-50/50'}`}>
                <div className={`border-b px-2 py-2 text-xs font-semibold ${date === today ? 'text-blue-700' : 'text-gray-600'}`}>{label} <span className="font-normal">{shortDate(date)}</span>{date === today && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-blue-500" />}</div>
                <div className="space-y-2 p-1.5">
                  {dayEntries.map(entry => {
                    const Card = entry.isHoliday ? 'div' : Link;
                    return <Card key={entryKey(entry)} to={entry.isHoliday ? undefined : teachingSessionLink(entry)} className={`block rounded-md border p-2 text-xs ${entry.isHoliday ? 'border-amber-200 bg-amber-50' : 'border-blue-100 bg-white hover:border-blue-300'}`}>
                    <p className="font-semibold text-blue-700">{entry.startTime}–{entry.endTime}</p>
                    <p className="mt-1 font-medium text-gray-800">{classMap[entry.class]?.name || 'Lớp học'}</p>
                    {entry.room && <p className="mt-0.5 truncate text-gray-400">{entry.room}</p>}
                    <p className={`mt-1 line-clamp-2 ${entry.isHoliday ? 'font-medium text-amber-800' : entry.topic ? 'text-gray-600' : 'italic text-gray-400'}`}>{entry.isHoliday ? 'Nghỉ' : entry.topic || 'Chưa lên bài'}</p>
                    {entry.note && <p className="mt-1 line-clamp-2 text-amber-700">{entry.note}</p>}
                    </Card>;
                  })}
                  {!dayEntries.length && <p className="py-4 text-center text-xs text-gray-300">—</p>}
                </div>
              </div>;
            })}
          </div>
        </div>}
      {editing && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="weekly-plan-title">
        <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-xl bg-white shadow-xl">
          <div className="flex items-center justify-between border-b p-4"><div><h2 id="weekly-plan-title" className="font-semibold text-gray-900">Kế hoạch tuần {shortDate(weekStart)} – {shortDate(addDays(weekStart, 6))}</h2><p className="mt-1 text-xs text-gray-500">Nội dung đã chọn sẽ được đưa vào mục Buổi dạy khi lưu.</p></div><button type="button" onClick={closeEditor} disabled={saving} title="Đóng (Esc)" aria-label="Đóng" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><FiX /></button></div>
          {!loading && !error && draft.length > 0 && <div className="border-b bg-gray-50 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <input value={request} maxLength={1000} disabled={suggesting || saving} onChange={event => setRequest(event.target.value)} aria-label="Yêu cầu cho AI" placeholder="Yêu cầu cho AI, ví dụ: tuần này ôn thi giữa kì" className="min-w-0 flex-1 basis-56 rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              <button type="button" onClick={suggest} disabled={suggesting || saving || !openCount} className="inline-flex items-center gap-2 rounded-lg border border-blue-600 px-3 py-2 text-sm font-medium text-blue-700 disabled:opacity-50"><FiZap />{suggesting ? 'AI đang chọn bài...' : openCount ? `AI gợi ý ${openCount} buổi trống` : 'Không còn buổi trống'}</button>
            </div>
            {suggested && <div role="status" className="mt-2 text-sm text-gray-700">
              <p>Đã điền {suggested.count} buổi, chưa lưu. {suggested.count > 0 && <button type="button" onClick={undoSuggestions} className="text-blue-700 underline">Bỏ gợi ý</button>}</p>
              {suggested.notices.map(notice => <p key={notice} className="mt-1 text-amber-800">{notice}</p>)}
            </div>}
          </div>}
          <div className="space-y-3 overflow-y-auto p-4">
            {loading ? <p className="text-sm text-gray-500">Đang tải...</p> : error ? <p className="text-sm text-red-600">{error}</p> : !draft.length ? <p className="text-sm text-gray-500">Tuần này chưa có lịch dạy. Thêm lịch học trong mục Lớp học trước khi lập kế hoạch.</p> : draft.map((entry, index) => {
              const groups = classPlanGroups(classMap[entry.class], contentByCourse).filter(group => group.lessons.length || group.exams.length);
              return <section key={entryKey(entry)} className="rounded-xl border border-gray-200 p-4">
                <h3 className="mb-3 flex flex-wrap items-baseline gap-x-3 text-gray-900">
                  <span className="font-bold">{classMap[entry.class]?.name || 'Lớp học'}</span>
                  <span className="text-sm tabular-nums text-gray-500">{DAYS[(new Date(`${entry.date}T00:00:00Z`).getUTCDay() + 6) % 7]} {shortDate(entry.date)}, {entry.startTime}–{entry.endTime}</span>
                </h3>
                <WeeklyContentPicker entry={entry} groups={groups} progress={progress?.[entry.class]} progressReady={Boolean(progress)} loading={loadingContent} disabled={saving}
                  open={openKey === entryKey(entry)} onOpenChange={open => setOpenKey(open ? entryKey(entry) : '')}
                  onChange={next => setDraft(prev => prev.map((item, i) => i === index ? { ...next, suggestion: '' } : item))} />
                {entry.suggestion && <p className="mt-2 text-sm text-blue-700">AI gợi ý: {entry.suggestion}</p>}
                {!entry.isHoliday && (entry.lesson || entry.exam || entry.topic?.trim()) && <WeeklyHomeworkPicker entry={entry} groups={groups} options={homeworkOptions} loading={loadingContent || (!homeworkOptions && !contentError)} disabled={saving || loadingContent || !homeworkOptions}
                  onChange={value => updateEntry(index, 'homeworkExams', value)} />}
                <label className="mt-3 block text-xs font-medium text-gray-600">{entry.isHoliday ? 'Ghi chú buổi nghỉ' : 'Ghi chú của thầy (không gửi phụ huynh)'}<textarea value={entry.note} maxLength={2000} disabled={saving} onChange={e => updateEntry(index, 'note', e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800" /></label>
              </section>;
            })}
          </div>
          {contentError && <p className="px-4 pb-3 text-sm text-red-600">{contentError} <button type="button" onClick={() => setContentReload(value => value + 1)} className="underline">Thử lại</button></p>}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t p-4">{draft.length > 0 && !loading && <p className="mr-auto w-full text-sm tabular-nums text-gray-500 sm:w-auto">{plannedCount}/{draft.length} buổi đã có kế hoạch</p>}<button type="button" onClick={closeEditor} disabled={saving} className="rounded-lg border px-4 py-2 text-sm text-gray-600">Đóng</button><button type="button" onClick={savePlan} disabled={saving || loading || !!error || !draft.length} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50"><FiSave />{saving ? 'Đang lưu...' : 'Lưu kế hoạch tuần'}</button></div>
        </div>
      </div>}
    </section>
  );
}
