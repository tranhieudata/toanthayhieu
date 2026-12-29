import { DAYS, addDays, entryKey, entryLessonIds, shortDate, weekEntries } from './weeklyTeachingPlan.js';

export const dayLabel = date => `${DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]} ${shortDate(date)}`;
export const slotKey = slot => `${slot.classId}|${slot.date}|${slot.startTime}`;
export const isOpenEntry = entry => !entry.isHoliday && !entryLessonIds(entry).length && !entry.exam && !entry.topic?.trim();

// Same shape as the weekly plan request; `extra` only marks what the assistant filled in.
export const planPayload = entries => entries.map(({ class: classId, date, startTime, endTime, lesson, extraLessons, exam, homeworkExams, topic, note, isHoliday }) => ({
  class: classId, date, startTime, endTime, lesson: lesson || null, extraLessons: extraLessons || [], exam: exam || null,
  homeworkExams: homeworkExams ?? null, topic, note, isHoliday,
}));

// Fills the slots that are still empty; anything chosen while waiting is kept.
export function applyPlanSuggestions(draft, slots) {
  const byKey = new Map(slots.map(slot => [entryKey(slot), slot]));
  let filled = 0;
  const entries = draft.map(entry => {
    const slot = byKey.get(entryKey(entry));
    if (!slot || !isOpenEntry(entry)) return entry;
    filled += 1;
    const [lesson = null, ...extraLessons] = slot.lessons.map(item => item._id);
    return {
      ...entry, lesson, extraLessons,
      topic: (slot.lessons.map(item => item.title).join(' + ') || slot.topic || '').slice(0, 500),
      lessonTitles: Object.fromEntries(slot.lessons.map(item => [item._id, item.title])),
      note: entry.note?.trim() ? entry.note : slot.note || '', suggestion: slot.reason,
    };
  });
  return { entries, filled };
}

// Adds lines to the note of one slot and returns the whole week, ready to save.
export function withSlotNote(classes, weekStart, saved, slot, lines) {
  let found = false;
  const entries = weekEntries(classes, weekStart, saved).map(entry => {
    if (`${entry.class}|${entry.date}|${entry.startTime}` !== slotKey(slot)) return entry;
    found = true;
    const current = (entry.note || '').split('\n').map(line => line.trim()).filter(Boolean);
    const note = [...current, ...lines.map(line => line.replace(/\$/g, '').trim()).filter(line => line && !current.includes(line))].join('\n');
    if (note.length > 2000) throw new Error('Ghi chú của buổi đã đầy (tối đa 2.000 ký tự)');
    return { ...entry, note };
  });
  if (!found) throw new Error('Không tìm thấy buổi dạy trong kế hoạch tuần');
  return planPayload(entries);
}

export function prepText(prep, title) {
  const section = (name, lines) => lines.length ? `${name}\n${lines.join('\n')}` : '';
  const list = items => items.map(item => `- ${item}`);
  return [
    title,
    section('MỤC TIÊU', list(prep.goals)),
    section('TIẾN TRÌNH', prep.timeline.map(item => `- ${item.minutes} phút · ${item.title}${item.detail ? `: ${item.detail}` : ''}`)),
    section('VÍ DỤ', prep.examples.map((item, index) => `${index + 1}. ${item.level ? `(${item.level}) ` : ''}${item.question}${item.solution ? `\nLời giải: ${item.solution}` : ''}`)),
    section('LỖI HAY GẶP', list(prep.mistakes)),
    section('CÂU HỎI GỢI MỞ', list(prep.questions)),
    section('GIAO VỀ NHÀ', list(prep.homework)),
    section('CẦN CHUẨN BỊ', list(prep.checklist)),
  ].filter(Boolean).join('\n\n');
}

export const reportPeriods = today => [
  { label: '7 ngày qua', from: addDays(today, -6), to: today },
  { label: '30 ngày qua', from: addDays(today, -29), to: today },
  { label: 'Tháng này', from: `${today.slice(0, 7)}-01`, to: today },
];
