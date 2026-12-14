import { gradeNumber } from './classGrade.js';

export function examGradeNumber(exam) {
  return gradeNumber(exam.level) ?? gradeNumber({ name: exam.examPackage?.meta?.grade });
}

export function groupExamsByGrade(exams) {
  const groups = new Map();
  for (const exam of exams) {
    const grade = examGradeNumber(exam);
    const label = grade ? `Khối ${grade}` : examGradeLabel(exam) || 'Chưa phân khối';
    if (!groups.has(label)) groups.set(label, { label, grade, exams: [] });
    groups.get(label).exams.push(exam);
  }
  return [...groups.values()].sort((a, b) => {
    if (a.label === 'Chưa phân khối') return 1;
    if (b.label === 'Chưa phân khối') return -1;
    return (a.grade ?? 99) - (b.grade ?? 99) || a.label.localeCompare(b.label, 'vi');
  });
}

export function gradePage(group, pages, size, highlightedId) {
  const { label, exams } = group;
  const total = exams.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const savedIndex = highlightedId ? exams.findIndex(exam => exam._id === highlightedId) : -1;
  const initial = savedIndex < 0 ? 1 : Math.floor(savedIndex / size) + 1;
  const page = Math.min(totalPages, Math.max(1, pages[label] ?? initial));
  const first = (page - 1) * size;
  return { label, total, page, totalPages, first, exams: exams.slice(first, first + size) };
}

export function examGradeLabel(exam) {
  const name = exam.level?.name;
  if (name) return /^(khối|lớp)\s*/i.test(name) ? name.replace(/^(khối|lớp)\s*/i, 'Khối ') : `Khối ${name}`;
  const grade = exam.examPackage?.meta?.grade;
  return grade ? `Khối ${String(grade).replace(/^(khối|lớp)\s*/i, '')}` : '';
}

export function examClassNames(exam) {
  return [...new Set([
    ...(exam.classSchedules || []).map(schedule => schedule.class?.name),
    ...(exam.homeworkClasses || []).map(cls => cls.name),
  ].filter(Boolean))];
}

export function filterAndSortExams(exams, search, usage, sort) {
  const normalize = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const query = normalize(search).trim();
  return exams.filter(exam => {
    if (usage === 'homework' && !exam.homeworkClasses?.length) return false;
    if (usage === 'exam' && !exam.classSchedules?.some(schedule => schedule.class)) return false;
    return normalize(exam.title).includes(query);
  }).sort((a, b) => {
    if (sort === 'title') return (a.title || '').localeCompare(b.title || '', 'vi');
    const field = sort === 'updated' ? 'updatedAt' : 'createdAt';
    return (Date.parse(b[field]) || 0) - (Date.parse(a[field]) || 0);
  });
}

export function getExamTimeStatus(exam, now = new Date()) {
  if (exam.startDate && new Date(exam.startDate) > now) return 'upcoming';
  if (exam.endDate && new Date(exam.endDate) < now) return 'ended';
  return 'active';
}

export function formatExamTime(date) {
  const time = new Date(date);
  const pad = value => String(value).padStart(2, '0');
  return `${pad(time.getDate())}/${pad(time.getMonth() + 1)} ${pad(time.getHours())}:${pad(time.getMinutes())}`;
}
