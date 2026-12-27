import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiCalendar, FiChevronLeft, FiChevronRight, FiToggleLeft, FiToggleRight } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../api/axios';
import {
  addDays, classWeekPlanEntries, entryKey, entryLessonIds, planLessonAutoOpenAt, teachingSessionLink, upcomingPlannedLessons, weekStartFor,
} from '../utils/weeklyTeachingPlan';

const dayFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'UTC', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric',
});
const shortDateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' });
const scheduleFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short',
});
const emptySetting = { isVisible: false, autoOpenAt: null };

const scheduleInputValue = date => date ? scheduleFormat.format(new Date(date)).replace(' ', 'T') : '';
const isLessonOpen = setting => Boolean(setting?.isVisible || (setting?.autoOpenAt && new Date(setting.autoOpenAt) <= new Date()));

export default function ClassWeeklyLessons({ classroom, onVisibilityChange }) {
  const [weekStart, setWeekStart] = useState(weekStartFor);
  const [plan, setPlan] = useState(null);
  const [reload, setReload] = useState(0);
  const [drafts, setDrafts] = useState({});
  const [undo, setUndo] = useState([]);
  const [busy, setBusy] = useState(false);
  const classId = classroom._id;
  const entries = plan?.weekStart === weekStart ? plan.entries : [];
  const settings = new Map((classroom.lessonVisibility || []).map(item => [String(item.lesson?._id || item.lesson), item]));
  const toSchedule = upcomingPlannedLessons(entries).filter(entry => {
    const setting = settings.get(entry.lesson);
    return !isLessonOpen(setting) && new Date(setting?.autoOpenAt || 0).getTime() !== planLessonAutoOpenAt(entry).getTime();
  });

  useEffect(() => {
    const controller = new AbortController();
    api.get('/teaching-sessions/week-plan', { params: { weekStart }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setPlan({ weekStart, entries: classWeekPlanEntries(data.entries || [], classId) });
      })
      .catch(() => {
        if (!controller.signal.aborted) setPlan({ weekStart, entries: [], error: true });
      });
    return () => controller.abort();
  }, [classId, weekStart, reload]);

  function changeWeek(nextWeek) {
    if (nextWeek === weekStart) return;
    setPlan(null);
    setDrafts({});
    setWeekStart(nextWeek);
  }

  async function updateLesson(lessonId, payload) {
    const { data } = await api.patch(`/classes/${classId}/lessons/${lessonId}/toggle`, payload);
    onVisibilityChange(classId, lessonId, data);
    setDrafts(current => {
      const next = { ...current };
      delete next[lessonId];
      return next;
    });
  }

  async function updateOne(lessonId, payload, successMessage) {
    setBusy(true);
    try {
      await updateLesson(lessonId, payload);
      setUndo(items => items.filter(item => item.lessonId !== lessonId));
      toast.success(successMessage);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không cập nhật được bài học');
    } finally {
      setBusy(false);
    }
  }

  function saveSchedule(lessonId, value) {
    const date = new Date(`${value}:00+07:00`);
    if (!value || !Number.isFinite(date.getTime())) return toast.error('Chọn giờ tự mở hợp lệ');
    return updateOne(lessonId, { isVisible: false, autoOpenAt: date.toISOString() }, 'Đã hẹn giờ tự mở bài học');
  }

  async function applyPlanSchedule() {
    setBusy(true);
    const updated = [];
    try {
      for (const entry of toSchedule) {
        const previous = settings.get(entry.lesson) || emptySetting;
        await updateLesson(entry.lesson, { isVisible: false, autoOpenAt: planLessonAutoOpenAt(entry).toISOString() });
        updated.push({ lessonId: entry.lesson, isVisible: previous.isVisible, autoOpenAt: previous.autoOpenAt });
      }
      toast.success(`Đã hẹn giờ mở theo kế hoạch cho ${updated.length} bài`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không hoàn tất được lịch tự mở');
    } finally {
      if (updated.length) setUndo(updated);
      setBusy(false);
    }
  }

  async function undoPlanSchedule() {
    setBusy(true);
    try {
      for (const { lessonId, isVisible, autoOpenAt } of undo) {
        await updateLesson(lessonId, { isVisible, autoOpenAt });
        setUndo(items => items.filter(item => item.lessonId !== lessonId));
      }
      toast.success('Đã hoàn tác lịch tự mở');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không hoàn tác được lịch tự mở');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-gray-900"><FiCalendar className="text-blue-600" /> Kế hoạch tuần của lớp</h2>
          <p className="mt-1 text-sm text-gray-500">{shortDateFormat.format(new Date(weekStart))} – {shortDateFormat.format(new Date(addDays(weekStart, 6)))}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-label="Tuần trước" disabled={busy} onClick={() => changeWeek(addDays(weekStart, -7))} className="btn-secondary p-2"><FiChevronLeft /></button>
          <button type="button" disabled={busy} onClick={() => changeWeek(weekStartFor())} className="btn-secondary text-sm">Tuần này</button>
          <button type="button" aria-label="Tuần sau" disabled={busy} onClick={() => changeWeek(addDays(weekStart, 7))} className="btn-secondary p-2"><FiChevronRight /></button>
          <Link to="/admin" className="btn-secondary text-sm">Kế hoạch tuần ở Tổng quan</Link>
        </div>
      </div>
      {plan?.weekStart !== weekStart ? <p role="status" className="p-4 text-sm text-gray-500">Đang tải kế hoạch…</p>
        : plan.error ? <div role="alert" className="p-4 text-sm text-red-700">Không tải được kế hoạch tuần. <button type="button" className="underline" onClick={() => { setPlan(null); setReload(value => value + 1); }}>Thử lại</button></div>
          : !entries.length ? <p className="p-5 text-sm text-gray-500">Lớp chưa có nội dung trong kế hoạch tuần này.</p>
            : <>
              {(toSchedule.length > 0 || undo.length > 0) && <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-blue-50/60 px-4 py-3">
                {toSchedule.length > 0 && <>
                  <button type="button" disabled={busy} onClick={applyPlanSchedule} className="btn-secondary text-sm">Hẹn mở theo kế hoạch</button>
                  <p className="text-sm text-gray-600">Mở bài trước giờ dạy 1 tiếng.</p>
                </>}
                {undo.length > 0 && <button type="button" disabled={busy} onClick={undoPlanSchedule} className="text-sm font-medium text-amber-700 hover:underline">Hoàn tác lịch tự mở</button>}
              </div>}
              <ul className="divide-y">
                {entries.map(entry => {
                  const lessonIds = entryLessonIds(entry);
                  return (
                    <li key={entryKey(entry)} className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-gray-500">{dayFormat.format(new Date(entry.date))} · {entry.startTime}–{entry.endTime}</p>
                        {entry.isHoliday ? <p className="mt-1 font-medium text-amber-700">Nghỉ</p> : (
                          <Link to={teachingSessionLink(entry)} className="mt-1 inline-block break-words font-medium text-blue-700 hover:underline">{entry.topic || 'Chưa có tên bài dự kiến'}</Link>
                        )}
                        {entry.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">{entry.note}</p>}
                        {!entry.isHoliday && !lessonIds.length && !entry.exam && <p className="mt-1 text-xs text-gray-500">Chưa liên kết bài học trong kế hoạch tuần.</p>}
                      </div>
                      {!entry.isHoliday && lessonIds.length > 0 && <div className="space-y-3">{lessonIds.map(lessonId => {
                        const setting = settings.get(lessonId) || emptySetting;
                        const open = isLessonOpen(setting);
                        const autoOpenValue = drafts[lessonId] ?? scheduleInputValue(setting.autoOpenAt || planLessonAutoOpenAt(entry));
                        const title = entry.lessonTitles?.[lessonId] || entry.topic || 'bài học';
                        return <div key={lessonId} className="flex flex-wrap items-end gap-2">
                        {lessonIds.length > 1 && <p className="w-full break-words text-sm font-medium text-gray-800">{title}</p>}
                        <label className="block text-xs text-gray-600">
                          Giờ tự mở
                          <input type="datetime-local" value={autoOpenValue} disabled={busy}
                            onChange={event => setDrafts(current => ({ ...current, [lessonId]: event.target.value }))}
                            className="mt-1 block rounded-lg border border-gray-300 px-2 py-1.5 text-sm" />
                        </label>
                        <button type="button" disabled={busy || !autoOpenValue} onClick={() => saveSchedule(lessonId, autoOpenValue)} className="btn-secondary text-sm">Lưu giờ</button>
                        <button type="button" role="switch" aria-checked={open} aria-label={`Hiển thị ${title} cho lớp`} disabled={busy}
                          onClick={() => updateOne(lessonId, open ? { isVisible: false, autoOpenAt: null } : { isVisible: true },
                            open ? 'Đã tắt bài học cho lớp' : 'Đã mở bài học cho lớp')}
                          className={`rounded-lg px-2 py-1 text-2xl ${open ? 'text-green-600' : 'text-gray-400'}`}>
                          {open ? <FiToggleRight /> : <FiToggleLeft />}
                        </button>
                        </div>;
                      })}</div>}
                    </li>
                  );
                })}
              </ul>
            </>}
    </section>
  );
}
