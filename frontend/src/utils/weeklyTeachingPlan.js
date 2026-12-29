export const DAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];

export function todayKey() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function addDays(key, days) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekStartFor(key = todayKey()) {
  const day = new Date(`${key}T00:00:00Z`).getUTCDay();
  return addDays(key, -((day + 6) % 7));
}

export function teachingDayStatuses(classroom, sessions, holidays) {
  const byDate = new Map();
  function record(date, time, status) {
    if (!byDate.has(date)) {
      const weekday = new Date(date).getUTCDay();
      const slots = (classroom.schedules || []).filter(slot => Number(slot.dayOfWeek) === weekday);
      byDate.set(date, new Map(slots.map(slot => [slot.startTime, 'planned'])));
    }
    const slots = byDate.get(date);
    const key = time || slots.keys().next().value;
    slots.set(key, status);
  }
  for (const { date, startTime } of holidays) record(date, startTime, 'off');
  // The journal is newest first. A completed lesson overrides an earlier holiday plan.
  for (const session of [...sessions].reverse()) {
    if (session.status === 'planned') continue;
    const status = ['skipped', 'rescheduled'].includes(session.status) ? 'off' : session.status;
    record(session.date.slice(0, 10), session.startTime, status);
  }
  return new Map([...byDate].map(([date, slots]) => [date, [...new Set(slots.values())]]));
}

export function classTeachingCalendar(classroom, month) {
  const weekdays = [...new Set((classroom?.schedules || [])
    .filter(schedule => schedule.dayOfWeek != null && schedule.dayOfWeek !== '')
    .map(schedule => Number(schedule.dayOfWeek))
    .filter(day => Number.isInteger(day) && day >= 0 && day <= 6)
    .map(day => (day + 6) % 7))].sort((a, b) => a - b);
  const starts = classroom?.startDate?.slice(0, 10);
  const ends = classroom?.endDate?.slice(0, 10);
  const weeks = [];
  if (!weekdays.length) return { weekdays, weeks };

  for (let monday = weekStartFor(`${month}-01`); monday.slice(0, 7) <= month; monday = addDays(monday, 7)) {
    const dates = weekdays.map(day => {
      const date = addDays(monday, day);
      return date.startsWith(month) && (!starts || date >= starts) && (!ends || date <= ends) ? date : null;
    });
    if (dates.some(Boolean)) weeks.push(dates);
  }
  return { weekdays, weeks };
}

export const entryKey = entry => `${entry.class?._id || entry.class}:${entry.date}:${entry.startTime}`;
export const shortDate = key => `${key.slice(8, 10)}/${key.slice(5, 7)}`;

export function entryLessonIds(entry) {
  return [...new Set([entry.lesson, ...(entry.extraLessons || [])].map(id => String(id?._id || id || '')).filter(Boolean))];
}

// The first chosen lesson is the main one; the rest are taught in the same slot.
export function withPlanLessons(entry, ids, titleOf = () => '') {
  const [lesson = null, ...extraLessons] = ids;
  return { ...entry, isHoliday: false, exam: null, lesson, extraLessons, topic: ids.map(titleOf).filter(Boolean).join(' + ').slice(0, 500) };
}

// Same rule as the server: exercises of the chosen lessons, unless they were given
// to other classes only or are a test that no class has yet.
export function automaticHomework(entry, options) {
  const exams = options?.exams ?? [];
  const homeworks = options?.homeworks ?? [];
  const classId = String(entry.class?._id || entry.class);
  const lessons = entry.exam ? [] : entryLessonIds(entry);
  return lessons.flatMap(lesson => [
    ...exams.filter(exam => exam.lesson === lesson && (exam.classes.length ? exam.classes.includes(classId) : !exam.isTest)),
    ...homeworks.filter(homework => homework.lesson === lesson && homework.class === classId),
  ]);
}

export function normalizeSearch(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim();
}

export function classWeekPlanEntries(entries, classId) {
  return entries.filter(entry => String(entry.class?._id || entry.class) === String(classId)
    && (entry.lesson || entry.exam || entry.isHoliday || entry.topic?.trim() || entry.note?.trim()))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}

export const planSessionStart = entry => new Date(`${entry.date}T${entry.startTime}:00+07:00`);
export const planLessonAutoOpenAt = entry => new Date(planSessionStart(entry).getTime() - 60 * 60 * 1000);

export function upcomingPlannedLessons(entries, now = new Date()) {
  const byLesson = new Map();
  for (const entry of entries) {
    if (entry.isHoliday || planSessionStart(entry) < now) continue;
    for (const lesson of entryLessonIds(entry)) {
      if (!byLesson.has(lesson)) byLesson.set(lesson, { ...entry, lesson });
    }
  }
  return [...byLesson.values()];
}

export function teachingSessionLink(entry) {
  const params = new URLSearchParams({ classId: String(entry.class?._id || entry.class), date: entry.date, startTime: entry.startTime, fromSchedule: '1' });
  if (entry.lesson) params.set('lessonId', String(entry.lesson._id || entry.lesson));
  return `/admin/teaching-sessions?${params}`;
}

export function classPlanGroups(classroom, contentByCourse) {
  return (classroom?.courses || []).map(course => {
    const id = String(course._id || course);
    const { lessons = [], exams = [] } = contentByCourse[id] || {};
    return {
      id, title: course.title || 'Khóa học',
      lessons: [...lessons].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.title || '').localeCompare(String(b.title || ''), 'vi')),
      exams,
    };
  });
}

export function weekEntries(classes, weekStart, saved = []) {
  const entries = new Map();
  classes.filter(cls => cls.isActive !== false).forEach(cls => (cls.schedules || []).forEach(schedule => {
    if (!schedule.startTime || !schedule.endTime || schedule.endTime <= schedule.startTime) return;
    const day = Number(schedule.dayOfWeek);
    if (!Number.isInteger(day) || day < 0 || day > 6) return;
    const date = addDays(weekStart, (day + 6) % 7);
    if ((cls.startDate && date < cls.startDate.slice(0, 10)) || (cls.endDate && date > cls.endDate.slice(0, 10))) return;
    const entry = { class: cls._id, date, startTime: schedule.startTime, endTime: schedule.endTime, topic: '', note: '', room: schedule.room || '' };
    entries.set(entryKey(entry), entry);
  }));
  saved.forEach(entry => {
    const key = entryKey(entry);
    entries.set(key, { ...entries.get(key), ...entry });
  });
  return [...entries.values()].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || String(a.class).localeCompare(String(b.class)));
}
