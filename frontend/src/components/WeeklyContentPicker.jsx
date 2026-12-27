import { useRef, useState } from 'react';
import { FiCheck, FiChevronDown, FiSearch, FiX } from 'react-icons/fi';
import { entryLessonIds, normalizeSearch, withPlanLessons } from '../utils/weeklyTeachingPlan';
import { lessonSections } from '../utils/lessonSections';

const states = {
  completed: { label: 'Đã học', row: 'border-emerald-200 bg-emerald-50 text-emerald-900', dot: 'bg-emerald-600' },
  partial: { label: 'Học dở', row: 'border-amber-200 bg-amber-50 text-amber-900', dot: 'bg-amber-500' },
  none: { label: 'Chưa học', row: 'border-gray-200 bg-white text-gray-900 hover:border-blue-300', dot: 'border border-gray-400' },
};
const filters = [['all', 'Tất cả'], ['none', 'Chưa học'], ['partial', 'Học dở'], ['completed', 'Đã học']];

export default function WeeklyContentPicker({ entry, groups, progress = {}, progressReady, loading, disabled, open, onOpenChange, onChange }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const beforeHoliday = useRef(null);
  const selectedIds = entryLessonIds(entry);
  const examId = entry.exam ? String(entry.exam) : '';
  const lessonTitles = new Map(groups.flatMap(group => group.lessons.map(lesson => [lesson._id, lesson.title])));
  const examTitles = new Map(groups.flatMap(group => group.exams.map(exam => [exam._id, exam.title])));
  const savedTitle = id => entry.lessonTitles?.[id] || (selectedIds.length === 1 ? entry.topic : '');
  const titleOf = id => lessonTitles.get(id) || savedTitle(id) || 'Bài đã lưu';
  const stateOf = id => progress[id] || 'none';
  const query = normalizeSearch(search);
  const matches = item => normalizeSearch(item.title).includes(query) && (filter === 'all' || stateOf(item._id) === filter);

  const changeLessons = ids => onChange(withPlanLessons(entry, ids, titleOf));
  const toggleLesson = id => changeLessons(selectedIds.includes(id) ? selectedIds.filter(item => item !== id) : [...selectedIds, id]);
  const toggleExam = id => onChange({
    ...withPlanLessons(entry, []), exam: examId === id ? null : id, topic: examId === id ? '' : (examTitles.get(id) || '').slice(0, 500),
  });
  const toggleHoliday = holiday => {
    if (holiday) beforeHoliday.current = entry;
    // Unticking brings back what was chosen before, with the latest note.
    onChange(holiday ? { ...withPlanLessons(entry, []), isHoliday: true } : { ...(beforeHoliday.current || entry), isHoliday: false, note: entry.note });
  };
  const allItems = [...new Map(groups.flatMap(group => [...group.lessons, ...group.exams]).map(item => [item._id, item])).values()];
  const counts = { all: allItems.length };
  for (const item of allItems) counts[stateOf(item._id)] = (counts[stateOf(item._id)] || 0) + 1;

  const sections = groups.map(group => ({
    ...group,
    parts: [
      ...lessonSections(group.lessons).map(part => ({ key: part.key, label: part.label, items: part.lessons.filter(matches), exam: false })),
      { key: 'exams', label: 'Đề', items: group.exams.filter(matches), exam: true },
    ].filter(part => part.items.length),
  })).filter(group => group.parts.length);

  const chips = examId ? [{ id: examId, title: `Đề · ${examTitles.get(examId) || entry.topic || 'Đề đã lưu'}`, remove: () => toggleExam(examId) }]
    : selectedIds.map(id => ({ id, title: titleOf(id), remove: () => toggleLesson(id) }));

  const renderItem = (item, isExam) => {
    const checked = isExam ? examId === item._id : selectedIds.includes(item._id);
    const status = stateOf(item._id);
    return (
      <button key={item._id} type="button" aria-pressed={checked} disabled={disabled} onClick={() => isExam ? toggleExam(item._id) : toggleLesson(item._id)}
        className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition-colors ${states[status].row} ${checked ? 'border-blue-500 ring-1 ring-blue-500' : ''}`}>
        <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border ${isExam ? 'rounded-full' : 'rounded'} ${checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-400 bg-white'}`}>{checked && <FiCheck size={12} />}</span>
        <span className="min-w-0 flex-1 break-words">{item.title}</span>
        <span className={status === 'none' ? 'sr-only' : 'shrink-0 text-xs font-medium leading-5'}>{states[status].label}</span>
      </button>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" disabled={disabled || entry.isHoliday} aria-expanded={open && !entry.isHoliday} onClick={() => onOpenChange(!open)}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 hover:border-blue-400 disabled:opacity-50">
          Chọn bài học hoặc đề <FiChevronDown aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open && !entry.isHoliday ? 'rotate-180' : ''}`} />
        </button>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" className="h-4 w-4" checked={Boolean(entry.isHoliday)} disabled={disabled} onChange={event => toggleHoliday(event.target.checked)} /> Buổi này nghỉ
        </label>
      </div>

      {!entry.isHoliday && (chips.length ? <ul className="flex flex-wrap gap-1.5" aria-label="Nội dung đã chọn">
        {chips.map(chip => <li key={chip.id} className="inline-flex max-w-full items-center gap-1 rounded-lg bg-blue-100 py-1 pl-2.5 pr-1 text-sm text-blue-900">
          <span className="min-w-0 break-words">{chip.title}</span>
          <button type="button" disabled={disabled} onClick={chip.remove} aria-label={`Bỏ chọn ${chip.title}`} className="shrink-0 rounded p-1 hover:bg-blue-200"><FiX size={13} /></button>
        </li>)}
      </ul> : entry.topic && <p className="text-sm text-gray-600">Đã lưu trước đây: {entry.topic}</p>)}

      {open && !entry.isHoliday && <div className="overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
        <div className="space-y-2 border-b border-gray-200 p-3">
          <label className="relative block">
            <FiSearch aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input type="search" autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="Tìm bài học hoặc đề, không cần gõ dấu"
              aria-label="Tìm bài học hoặc đề" className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm text-gray-900" />
          </label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo tình trạng">
            {filters.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${filter === key ? 'border-blue-500 bg-blue-100 font-semibold text-blue-800' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400'}`}>
              {states[key] && <span className={`h-2 w-2 rounded-full ${states[key].dot}`} />}{label} <span className="tabular-nums">{counts[key] || 0}</span>
            </button>)}
          </div>
          {!progressReady && !loading && <p className="text-xs text-amber-700">Chưa tải được tình trạng đã học, màu có thể chưa đúng.</p>}
        </div>
        <div className="max-h-[45vh] space-y-4 overflow-y-auto p-3">
          {sections.map(group => {
            const lessonParts = group.parts.filter(part => !part.exam);
            const examPart = group.parts.find(part => part.exam);
            return <div key={group.id}>
              {(groups.length > 1) && <h4 className="mb-2 text-sm font-bold text-gray-900">{group.title}</h4>}
              <div className={`grid items-start gap-x-4 gap-y-3 ${lessonParts.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                {lessonParts.map(part => <div key={part.key} className="min-w-0 space-y-1.5">
                  <h5 className="text-xs font-semibold text-gray-600">{part.label}</h5>
                  {part.items.map(item => renderItem(item, false))}
                </div>)}
              </div>
              {examPart && <div className="mt-3 space-y-1.5">
                <h5 className="text-xs font-semibold text-gray-600">Đề <span className="font-normal">(mỗi buổi một đề, thay cho bài học)</span></h5>
                <div className="grid gap-1.5 sm:grid-cols-2">{examPart.items.map(item => renderItem(item, true))}</div>
              </div>}
            </div>;
          })}
          {!sections.length && <p className="p-4 text-center text-sm text-gray-500">{loading ? 'Đang tải bài học và đề…' : groups.length ? 'Không có nội dung phù hợp.' : 'Lớp chưa có bài học hoặc đề để chọn.'}</p>}
        </div>
      </div>}
    </div>
  );
}
