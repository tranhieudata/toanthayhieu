import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import TeachingDatePicker from '../../components/TeachingDatePicker';
import LessonAssignments from '../../components/LessonAssignments';
import { openExamPrintLink } from '../../utils/examPrint';
import { classTeachingCalendar, todayKey } from '../../utils/weeklyTeachingPlan';
import toast from 'react-hot-toast';
import {
  FiBookOpen,
  FiCalendar,
  FiCopy,
  FiEdit2,
  FiFileText,
  FiRefreshCw,
  FiSave,
  FiZap,
} from 'react-icons/fi';

const toDateInputValue = date => new Date(date).toISOString().slice(0, 10);

function classHasScheduleOn(cls, date) {
  return classTeachingCalendar(cls, date.slice(0, 7)).weeks.some(week => week.includes(date));
}

const statusOptions = [
  { value: 'planned', label: 'Dự kiến' },
  { value: 'completed', label: 'Đã dạy xong' },
  { value: 'partial', label: 'Dạy một phần' },
  { value: 'rescheduled', label: 'Dời sang buổi sau' },
  { value: 'skipped', label: 'Bỏ qua / thay thế' },
];

const statusClass = {
  planned: 'bg-blue-50 text-blue-700 border-blue-100',
  completed: 'bg-green-50 text-green-700 border-green-100',
  partial: 'bg-amber-50 text-amber-700 border-amber-100',
  rescheduled: 'bg-purple-50 text-purple-700 border-purple-100',
  skipped: 'bg-gray-50 text-gray-600 border-gray-100',
};

function formatDate(date) {
  if (!date) return '';
  return new Date(date).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

function sortSessionsByTeachingDate(items = []) {
  return [...items].sort((a, b) => {
    const dateA = a?.date ? new Date(a.date).getTime() : 0;
    const dateB = b?.date ? new Date(b.date).getTime() : 0;
    if (dateA !== dateB) return dateB - dateA;
    return new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime();
  });
}

function upsertSession(items = [], nextSession) {
  if (!nextSession?._id) return sortSessionsByTeachingDate(items);
  const filtered = items.filter(session => String(session._id) !== String(nextSession._id));
  return sortSessionsByTeachingDate([nextSession, ...filtered]);
}

function getSessionLessonId(session) {
  return session?.actualLesson?._id || session?.actualLesson || session?.plannedLesson?._id || session?.plannedLesson || '';
}

const joinTitles = lessons => lessons.map(lesson => lesson?.title).filter(Boolean).join(' + ');

function TeachingPlanCard({ title, plan, empty }) {
  return (
    <section className="card p-4">
      <h2 className="font-semibold text-gray-900">{title}</h2>
      {plan ? (
        <>
          <p className="mt-1 text-xs text-gray-500">{formatDate(plan.date)} · {plan.startTime}–{plan.endTime}</p>
          <p className="mt-2 break-words text-sm font-medium text-gray-800">{plan.isHoliday ? 'Nghỉ' : plan.topic || 'Chưa có bài dự kiến'}</p>
          {!plan.isHoliday && plan.exam && <button type="button" onClick={() => openExamPrintLink(plan.exam._id || plan.exam)} className="mt-1 text-sm text-blue-700 hover:underline">Mở đề kiểm tra</button>}
          {plan.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">{plan.note}</p>}
        </>
      ) : <p className="mt-2 text-sm text-gray-500">{empty}</p>}
    </section>
  );
}

export default function AdminTeachingSessions() {
  const [searchParams] = useSearchParams();
  const initialClassId = searchParams.get('classId') || '';
  const dateParam = searchParams.get('date') || '';
  const initialDate = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) && Number.isFinite(new Date(dateParam).getTime()) ? dateParam : '';
  const [sessionStartTime, setSessionStartTime] = useState(searchParams.get('startTime') || '');
  const [journalSessionId, setJournalSessionId] = useState('');
  const routeKey = searchParams.toString();
  const [loadedClassId, setLoadedClassId] = useState('');
  const [classes, setClasses] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState(initialClassId);
  const [sessionDate, setSessionDate] = useState(initialDate);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [planner, setPlanner] = useState(null);
  const [availableSlots, setAvailableSlots] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [currentSession, setCurrentSession] = useState(null);
  const [loadingPlanner, setLoadingPlanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [form, setForm] = useState({ status: 'planned', summary: '' });
  const plannerRequestRef = useRef(0);
  const selectedClass = classes.find(cls => cls._id === selectedClassId);
  const selectedLesson = planner?.lesson;
  const selectedLessonId = selectedLesson?._id;
  const sessionLessons = selectedLesson ? [selectedLesson, ...(planner.extraLessons || [])] : [];
  const selectedExam = planner?.exam;
  const selectedSlot = planner?.calendarEntry;
  const activeStartTime = sessionStartTime || selectedSlot?.startTime || '';
  const hasContent = Boolean(!selectedSlot?.isHoliday && (selectedLessonId || selectedExam || selectedSlot?.topic?.trim()));
  const canEditSession = Boolean(!selectedSlot?.isHoliday && (hasContent || currentSession?._id || selectedSlot?.startTime)
    && !loadingPlanner && loadedClassId === selectedClassId);
  const statusChanged = form.status !== (currentSession?.status || 'planned');

  const summaryChanged = form.summary !== (currentSession?.summary || '');
  const hasChanges = statusChanged || summaryChanged;

  const journalDays = useMemo(() => {
    const groups = new Map();
    sortSessionsByTeachingDate(sessions).forEach(session => {
      const date = toDateInputValue(session.date);
      if (!groups.has(date)) groups.set(date, []);
      groups.get(date).push(session);
    });
    return [...groups].map(([date, items]) => ({ date, items }));
  }, [sessions]);

  useEffect(() => {
    ++plannerRequestRef.current;
    setLoadedClassId('');
    setSelectedClassId(initialClassId);
    setAvailableSlots([]);
    setSessionDate(initialDate);
    setDatePickerOpen(false);
    setSessionStartTime(searchParams.get('startTime') || '');
    setJournalSessionId('');
  }, [routeKey]);

  useEffect(() => {
    let active = true;
    api.get('/classes').then(({ data }) => {
      if (!active) return;
      const items = data || [];
      setClasses(items);
      const today = todayKey();
      const defaultClass = initialClassId
        ? items.find(item => item._id === initialClassId)
        : items.find(item => classHasScheduleOn(item, today)) || items[0];
      if (initialClassId && !defaultClass) toast.error('Không tìm thấy lớp trong lịch đã chọn');
      if (!defaultClass) return;
      setSelectedClassId(current => current || defaultClass._id);
      if (!initialDate) {
        const hasClassToday = classHasScheduleOn(defaultClass, today);
        setSessionDate(hasClassToday ? today : '');
        setDatePickerOpen(!hasClassToday);
      }
    }).catch(() => { if (active) toast.error('Không tải được danh sách lớp'); });
    return () => { active = false; };
  }, [routeKey]);

  useEffect(() => {
    let active = true;
    ++plannerRequestRef.current;
    setLoadedClassId('');
    setPlanner(null);
    setCurrentSession(null);
    setSessions([]);
    setHolidays([]);
    setForm({ status: 'planned', summary: '' });
    if (!selectedClassId) return undefined;
    const load = async () => {
      try {
        const { data } = await api.get('/teaching-sessions', { params: { classId: selectedClassId, includeHolidays: true } });
        if (!active) return;
        setSessions(sortSessionsByTeachingDate(data.sessions));
        setHolidays(data.holidays);
        setLoadedClassId(selectedClassId);
      } catch (error) {
        if (active) toast.error(error.response?.data?.message || 'Không tải được nhật ký của lớp');
      }
    };
    load();
    return () => { active = false; ++plannerRequestRef.current; };
  }, [selectedClassId, routeKey]);

  const loadSessions = async (expectedRequestId = plannerRequestRef.current) => {
    if (!selectedClassId) return;
    try {
      const { data } = await api.get('/teaching-sessions', { params: { classId: selectedClassId } });
      if (expectedRequestId === plannerRequestRef.current) setSessions(sortSessionsByTeachingDate(data || []));
    } catch {
      if (expectedRequestId === plannerRequestRef.current) setSessions([]);
    }
  };

  const loadPlanner = async () => {
    if (!sessionDate || !selectedClassId || loadedClassId !== selectedClassId) return;
    const requestId = ++plannerRequestRef.current;
    setLoadingPlanner(true);
    setPlanner(null);
    setCurrentSession(null);
    setForm({ status: 'planned', summary: '' });
    try {
      const params = { classId: selectedClassId, date: sessionDate };
      if (sessionStartTime) params.startTime = sessionStartTime;
      if (journalSessionId) params.sessionId = journalSessionId;
      if (selectedClassId === initialClassId && sessionDate === initialDate && searchParams.has('lessonId')) {
        params.lessonId = searchParams.get('lessonId');
      }
      const { data } = await api.get('/teaching-sessions/planner', { params });
      const homeworks = (data.homeworks || []).filter((homework) => {
        const homeworkClassId = homework.class?._id || homework.class;
        return !homeworkClassId || String(homeworkClassId) === String(selectedClassId);
      });
      if (requestId !== plannerRequestRef.current) return;
      setPlanner({ ...data, homeworks });
      setAvailableSlots(data.slots || []);
      setCurrentSession(data.currentSession || null);
      setForm({
        status: data.currentSession?.status || 'planned',
        summary: data.currentSession?.summary || '',
      });
      await loadSessions(requestId);
    } catch (err) {
      if (requestId !== plannerRequestRef.current) return;
      toast.error(err.response?.data?.message || 'Không tải được kế hoạch buổi dạy');
    } finally {
      if (requestId === plannerRequestRef.current) setLoadingPlanner(false);
    }
  };

  useEffect(() => {
    loadPlanner();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { ++plannerRequestRef.current; };
  }, [loadedClassId, selectedClassId, sessionDate, sessionStartTime, journalSessionId, routeKey]);

  const needsSummary = hasContent && !currentSession?.summary?.trim()
    && ['planned', 'completed', 'partial'].includes(currentSession?.status);
  const refreshSessionId = currentSession?.holdCompletion ? null : (currentSession?.weeklyPlanKey && currentSession.status === 'planned') ||
    (needsSummary && (currentSession.weeklyPlanKey || currentSession.status !== 'planned'))
    ? currentSession._id : null;
  const summaryEndTime = currentSession?.endTime;

  useEffect(() => {
    if (!refreshSessionId || !summaryEndTime || saving || generatingSummary) return;
    const endsAt = Date.parse(`${sessionDate}T${summaryEndTime}:00+07:00`);
    if (!Number.isFinite(endsAt)) return;
    const requestId = plannerRequestRef.current;
    const controller = new AbortController();
    let checking = false;

    async function refreshSession() {
      if (checking || document.hidden || Date.now() < endsAt) return;
      checking = true;
      try {
        const { data } = await api.get(`/teaching-sessions/${refreshSessionId}`, { signal: controller.signal });
        if (controller.signal.aborted || requestId !== plannerRequestRef.current || !data) return;
        if (data.status === currentSession.status && data.summary === currentSession.summary) return;
        setCurrentSession(data);
        setSessions(prev => upsertSession(prev, data));
        setForm(prev => ({
          ...prev,
          status: prev.status === currentSession.status ? data.status : prev.status,
          summary: prev.summary === (currentSession.summary || '') ? data.summary || '' : prev.summary,
        }));
      } catch {
        // A temporary request failure can be retried on the next refresh.
      } finally {
        checking = false;
      }
    }

    void refreshSession();
    const timer = window.setInterval(refreshSession, 30000);
    document.addEventListener('visibilitychange', refreshSession);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshSession);
    };
  }, [refreshSessionId, summaryEndTime, sessionDate, currentSession, saving, generatingSummary]);

  const selectSlot = (date, startTime = '', sessionId = '') => {
    if (date === sessionDate && startTime === sessionStartTime && sessionId === journalSessionId) return;
    ++plannerRequestRef.current;
    setPlanner(null);
    if (date !== sessionDate) setAvailableSlots([]);
    setSessionDate(date);
    setSessionStartTime(startTime);
    setJournalSessionId(sessionId);
    if (!date) {
      setCurrentSession(null);
      setForm({ status: 'planned', summary: '' });
      setLoadingPlanner(false);
    }
  };

  const generateSummary = async () => {
    if (!canEditSession) return;
    const requestId = plannerRequestRef.current;
    setGeneratingSummary(true);
    try {
      const { data } = await api.post('/teaching-sessions/parent-summary', {
        classId: selectedClassId,
        lessonIds: sessionLessons.map(lesson => lesson._id),
        examId: selectedExam?._id,
        date: sessionDate,
        startTime: selectedSlot?.startTime || currentSession?.startTime || sessionStartTime,
        baseUrl: window.location.origin,
      });
      if (requestId !== plannerRequestRef.current) return;
      setForm((prev) => ({ ...prev, summary: data.summary || prev.summary }));
      toast.success('Đã tạo nhận xét theo mẫu, bấm Lưu buổi dạy để lưu');
    } catch (err) {
      if (requestId === plannerRequestRef.current) toast.error(err.response?.data?.message || err.message || 'Không tạo được nhận xét');
    } finally {
      setGeneratingSummary(false);
    }
  };

  const copyParentSummary = async () => {
    const text = form.summary?.trim().replace(/(^|\s)(\/print\/(?:homework|exam)\/\S+)/g, `$1${window.location.origin}$2`);
    if (!text) return toast.error('Chưa có nhận xét để copy');
    try {
      await navigator.clipboard?.writeText(text);
      toast.success('Đã copy nhận xét gửi phụ huynh');
    } catch {
      toast.error('Không copy được nội dung');
    }
  };

  const saveSession = async () => {
    if (!canEditSession || saving || generatingSummary) return;

    const requestId = plannerRequestRef.current;
    setSaving(true);
    try {
      const journal = {
        ...(!currentSession || statusChanged ? { status: form.status } : {}),
        ...(!currentSession || summaryChanged ? { summary: form.summary } : {}),
      };
      const payload = currentSession && (!selectedLessonId || (statusChanged && !summaryChanged)) ? journal : {
        plannedExam: selectedExam?._id,
        class: selectedClassId,
        date: sessionDate,
        startTime: currentSession?.startTime || selectedSlot?.startTime || sessionStartTime,
        endTime: currentSession?.endTime || selectedSlot?.endTime || '',
        plannedLesson: selectedSlot?.lesson || getSessionLessonId(currentSession) || selectedLessonId,
        actualLesson: selectedLessonId || undefined,
        ...journal,
        homeworks: (planner?.homeworks || []).map((homework) => homework._id),
      };
      const { data } = currentSession?._id
        ? await api.put(`/teaching-sessions/${currentSession._id}`, payload)
        : await api.post('/teaching-sessions', payload);
      if (requestId !== plannerRequestRef.current) return;
      setCurrentSession(data || null);
      setForm(prev => ({
        ...prev,
        status: data.status,
        summary: prev.summary === form.summary ? data.summary || '' : prev.summary,
      }));
      setSessions((prev) => upsertSession(prev, data));
      toast.success('Đã lưu buổi dạy');
      await loadSessions();
    } catch (err) {
      if (requestId === plannerRequestRef.current) toast.error(err.response?.data?.message || 'Không lưu được buổi dạy');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="teaching-workspace space-y-4">
      <header className="teaching-actions">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-bold"><FiBookOpen className="text-blue-600" /> Buổi dạy</h1>
          <p role="status" className="mt-1 text-xs text-gray-500">
            {sessionDate ? [selectedClass?.name, formatDate(sessionDate), activeStartTime].filter(Boolean).join(' · ')
              : 'Chọn lớp và ngày dạy'}
            {canEditSession && hasChanges && !saving && <strong className="text-amber-600"> · Chưa lưu</strong>}
          </p>
        </div>
        <div className="teaching-save-bar flex shrink-0 items-center gap-2">
          <button type="button" title="Tải lại" aria-label="Tải lại" onClick={loadPlanner}
            disabled={saving || generatingSummary || loadingPlanner || !sessionDate || loadedClassId !== selectedClassId}
            className="btn-secondary flex items-center justify-center gap-2 disabled:opacity-50">
            <FiRefreshCw className={loadingPlanner ? 'animate-spin' : ''} /><span className="hidden sm:inline">Tải lại</span>
          </button>
          <button type="button" onClick={saveSession} disabled={saving || generatingSummary || !canEditSession}
            className="btn-primary flex items-center justify-center gap-2">
            <FiSave /> {saving ? 'Đang lưu…' : 'Lưu buổi dạy'}
          </button>
        </div>
      </header>

      <div className={`grid grid-cols-1 gap-3 sm:gap-4 card p-4 ${availableSlots.length > 1 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        <div>
          <label htmlFor="teaching-class" className="mb-1 block text-xs font-medium text-gray-500">Lớp dạy</label>
          <select id="teaching-class" className="input-field" value={selectedClassId} onChange={(event) => {
            selectSlot('');
            setSelectedClassId(event.target.value);
            setLoadedClassId('');
            setDatePickerOpen(true);
          }}>
            {classes.map((cls) => <option key={cls._id} value={cls._id}>{cls.name}</option>)}
          </select>
        </div>
        <TeachingDatePicker classroom={selectedClass} date={sessionDate} open={datePickerOpen}
          sessions={sessions} holidays={holidays}
          onOpenChange={setDatePickerOpen} onSelect={selectSlot}>
          {availableSlots.length > 1 && (
            <select aria-label="Ca dạy trong ngày" className="input-field" value={activeStartTime}
              onChange={event => selectSlot(sessionDate, event.target.value)}>
              {availableSlots.map(slot => <option key={slot.startTime} value={slot.startTime}>{slot.startTime}–{slot.endTime}{slot.isHoliday ? ' · Nghỉ' : ''}</option>)}
            </select>
          )}
          {loadingPlanner ? <p role="status">Đang tải buổi dạy…</p>
            : selectedSlot?.isHoliday ? <p className="text-red-700">Buổi này nghỉ.</p>
            : selectedLessonId ? (
              sessionLessons.map(lesson => <div key={lesson._id}>
                <p className="break-words font-semibold text-blue-900">{lesson.title}</p>
                <LessonAssignments lessonId={lesson._id} classId={selectedClassId} onOpenExam={openExamPrintLink} />
              </div>)
            ) : selectedExam ? <button type="button" className="block text-left text-blue-700 hover:underline" onClick={() => openExamPrintLink(selectedExam._id)}>{selectedExam.title}</button>
              : <p className="text-gray-500">{selectedSlot?.topic || 'Chưa có bài học cho buổi này.'}</p>}
        </TeachingDatePicker>
        {availableSlots.length > 1 && <div>
          <label htmlFor="teaching-slot" className="mb-1 block text-xs font-medium text-gray-500">Giờ dạy</label>
          <select id="teaching-slot" className="input-field" value={availableSlots.some(slot => slot.startTime === activeStartTime) ? activeStartTime : ''} onChange={event => selectSlot(sessionDate, event.target.value)}>
            <option value="" disabled>Chọn giờ dạy</option>
            {availableSlots.map(slot => <option key={slot.startTime} value={slot.startTime}>{slot.startTime}–{slot.endTime}{slot.isHoliday ? ' · Nghỉ' : ''}</option>)}
          </select>
        </div>}
      </div>

      {loadingPlanner && <p role="status" className="text-sm text-gray-500">Đang tải kế hoạch dạy…</p>}
      {planner && <div className="grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-2">
        <div>
          <TeachingPlanCard title="Kế hoạch buổi đã chọn" plan={selectedSlot} empty="Chưa có kế hoạch cho lớp vào ngày đã chọn." />
          {selectedSlot && !selectedSlot.isHoliday && <Link className="mt-2 inline-flex items-center gap-2 py-1 text-sm font-medium text-blue-700 hover:underline"
            to={`/admin/assistant?${new URLSearchParams({ tab: 'prep', classId: selectedClassId, date: sessionDate, startTime: selectedSlot.startTime, endTime: selectedSlot.endTime || '', topic: selectedSlot.topic || '' })}`}>
            <FiZap /> Soạn bài với trợ lý AI
          </Link>}
        </div>
        <TeachingPlanCard title="Kế hoạch buổi trước" plan={planner.previousPlan} empty="Chưa có kế hoạch buổi trước cho lớp này." />
      </div>}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <section className="card p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 break-words">
                <h2 className="text-lg font-semibold text-gray-900">Nhật ký buổi dạy</h2>
                {selectedLesson && joinTitles(sessionLessons) !== selectedSlot?.topic && <p className="mt-1 text-sm text-gray-500">{joinTitles(sessionLessons)}</p>}
                {selectedExam && selectedExam._id !== selectedSlot?.exam && <button type="button" onClick={() => openExamPrintLink(selectedExam._id)} className="mt-1 text-left text-sm text-blue-700 hover:underline">{selectedExam.title}</button>}
              </div>
              <label className="teaching-status-field flex flex-wrap items-center gap-2 text-sm text-gray-600">
                Trạng thái
                <select id="teaching-status" className="input-field" disabled={!canEditSession || saving}
                  value={form.status} onChange={event => setForm(prev => ({ ...prev, status: event.target.value }))}>
                  {statusOptions.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}
                </select>
              </label>
            </div>
            {canEditSession && !statusChanged && currentSession?.holdCompletion &&
              <p className="text-xs text-gray-500">Đã đặt lại về Dự kiến. Hãy cập nhật thủ công khi dạy xong.</p>}

            <div className="mt-4">
              <div className="teaching-summary-tools mb-2 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="teaching-summary" className="mr-auto block text-xs font-medium text-gray-500">Nhận xét gửi phụ huynh</label>
                {hasContent && <button
                  type="button"
                  onClick={generateSummary}
                  disabled={saving || generatingSummary || !canEditSession}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  <FiFileText size={14} /> {generatingSummary ? 'Đang tạo...' : form.summary?.trim() ? 'Tạo lại theo mẫu' : 'Tạo theo mẫu'}
                </button>}
                <button
                  type="button"
                  onClick={copyParentSummary}
                  disabled={!canEditSession || !form.summary?.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  <FiCopy size={14} /> Sao chép
                </button>
              </div>
              {!loadingPlanner && !form.summary?.trim() && (
                <p role="status" className="mb-2 text-xs text-gray-500">
                  {!sessionDate ? 'Chọn ngày dạy để xem nhận xét.'
                    : selectedSlot?.isHoliday ? 'Buổi nghỉ không có nhận xét.'
                    : !hasContent ? 'Chọn bài học hoặc đề trong kế hoạch tuần để tạo nhận xét.'
                    : refreshSessionId && summaryEndTime ? `Nhận xét sẽ tự tạo sau ${summaryEndTime}. Bạn cũng có thể tạo ngay.`
                    : 'Bấm Tạo theo mẫu, xem lại rồi lưu buổi dạy.'}
                </p>
              )}
              <textarea
                id="teaching-summary"
                disabled={!canEditSession}
                className="teaching-summary-field input-field min-h-[260px]"
                value={form.summary}
                onChange={(event) => setForm((prev) => ({ ...prev, summary: event.target.value }))}
                placeholder="Kính gửi phụ huynh lớp…"
              />
            </div>

            {selectedLessonId && <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {sessionLessons.map(lesson => <a key={lesson._id} href={`/admin/lessons/${lesson._id}/edit`} className="btn-secondary flex min-w-0 items-center justify-center gap-2">
                <FiEdit2 className="shrink-0" /> <span className="min-w-0 break-words">{sessionLessons.length > 1 ? `Sửa: ${lesson.title}` : 'Sửa nội dung bài học'}</span>
              </a>)}
            </div>}
          </section>
        </div>

        <aside className="min-w-0 space-y-6">
          <section className="card p-4 sm:p-5">
            <h3 className="mb-3 flex items-center gap-2 font-semibold text-gray-900">
              <FiCalendar className="text-blue-600" /> Nhật ký theo ngày
            </h3>
            {journalDays.length ? (
              <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1 xl:max-h-[480px]">
                {journalDays.map(group => <div key={group.date}>
                  <h4 className="sticky top-0 mb-2 rounded bg-gray-100 px-3 py-2 text-xs font-semibold text-gray-600">{formatDate(group.date)}</h4>
                  <div className="space-y-2">{group.items.map(session => {
                    const mainLesson = session.actualLesson || session.plannedLesson;
                    const title = mainLesson ? joinTitles([mainLesson, ...(session.extraLessons || [])]) : session.plannedExam?.title;
                    const isSelected = currentSession?._id === session._id;
                    return <button key={session._id} type="button" onClick={() => {
                      selectSlot(toDateInputValue(session.date), session.startTime || '', session._id);
                    }} className={`w-full rounded-lg border p-3 text-left text-sm transition hover:border-blue-200 hover:bg-blue-50/50 ${isSelected ? 'border-blue-200 bg-blue-50/70' : 'border-gray-100 bg-white'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0"><p className="font-medium text-gray-900 [overflow-wrap:anywhere]">{title || 'Buổi dạy'}</p>{session.startTime && <p className="mt-1 text-xs text-gray-500">{session.startTime}–{session.endTime}</p>}</div>
                        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${statusClass[session.status] || statusClass.planned}`}>{statusOptions.find(item => item.value === session.status)?.label || session.status}</span>
                      </div>
                      {session.summary && <p className="mt-2 line-clamp-2 text-gray-600 [overflow-wrap:anywhere]">{session.summary}</p>}
                    </button>;
                  })}</div>
                </div>)}
              </div>
            ) : <p className="text-sm text-gray-400">Chưa có nhật ký buổi dạy. Các buổi đã lưu sẽ hiện theo ngày mới nhất trước.</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
