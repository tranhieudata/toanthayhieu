import { useState } from 'react';
import { FiCheck, FiChevronDown, FiSearch, FiX } from 'react-icons/fi';
import { automaticHomework, entryLessonIds, normalizeSearch } from '../utils/weeklyTeachingPlan';

const RESULT_LIMIT = 30;

// `entry.homeworkExams` is null while the exercises of the chosen lessons are used.
export default function WeeklyHomeworkPicker({ entry, groups, options, loading, disabled, onChange }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const courseIds = groups.map(group => group.id);
  const lessonIds = entryLessonIds(entry);
  const exercises = (options?.exams || []).filter(exam => courseIds.includes(exam.course))
    .sort((a, b) => lessonIds.includes(b.lesson) - lessonIds.includes(a.lesson));
  const choices = [...new Map([...exercises, ...groups.flatMap(group => group.exams)].map(exam => [exam._id, exam])).values()];
  const examIds = new Set(choices.map(exam => exam._id));
  const automatic = !Array.isArray(entry.homeworkExams);
  const selected = automatic ? automaticHomework(entry, options)
    : entry.homeworkExams.map(id => choices.find(exam => exam._id === id) || { _id: id, title: 'Bài tập đã lưu' });
  const selectedIds = selected.map(item => item._id);
  const query = normalizeSearch(search);
  const matches = choices.filter(exam => normalizeSearch(exam.title).includes(query));

  const toggle = id => onChange((selectedIds.includes(id) ? selectedIds.filter(item => item !== id) : [...selectedIds, id])
    .filter(item => examIds.has(item) || !automatic));

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" disabled={disabled} aria-expanded={open} onClick={() => setOpen(value => !value)}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 hover:border-blue-400 disabled:opacity-50">
          Bài tập về nhà <FiChevronDown aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
        </button>
        {automatic ? <span className="text-xs text-gray-500">Tự lấy theo bài học</span>
          : <button type="button" disabled={disabled} onClick={() => onChange(null)} className="text-xs font-medium text-blue-700 hover:underline">Lấy lại theo bài học</button>}
      </div>

      {selected.length ? <ul className="flex flex-wrap gap-1.5" aria-label="Bài tập về nhà đã chọn">
        {selected.map(item => <li key={item._id} className="inline-flex max-w-full items-center gap-1 rounded-lg border border-gray-200 bg-gray-100 px-2.5 py-1 text-sm text-gray-800">
          <span className="min-w-0 break-words">{item.title}</span>
          {(!automatic || examIds.has(item._id)) && <button type="button" disabled={disabled} onClick={() => toggle(item._id)} aria-label={`Bỏ ${item.title}`} className="-mr-1.5 shrink-0 rounded p-1 hover:bg-gray-200"><FiX size={13} /></button>}
        </li>)}
      </ul> : <p className="text-sm text-gray-500">{loading ? 'Đang tải bài tập…' : !options ? 'Chưa tải được bài tập.' : automatic ? 'Bài học này chưa có bài tập.' : 'Buổi này không giao bài tập.'}</p>}

      {open && <div className="overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
        <label className="relative block border-b border-gray-200 p-3">
          <FiSearch aria-hidden="true" className="absolute left-6 top-1/2 -translate-y-1/2 text-gray-400" />
          <input type="search" autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="Tìm bài tập, không cần gõ dấu"
            aria-label="Tìm bài tập về nhà" className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm text-gray-900" />
        </label>
        <div className="max-h-64 space-y-1.5 overflow-y-auto p-3">
          {matches.slice(0, RESULT_LIMIT).map(exam => {
            const checked = selectedIds.includes(exam._id);
            return <button key={exam._id} type="button" aria-pressed={checked} disabled={disabled} onClick={() => toggle(exam._id)}
              className={`flex w-full items-start gap-2 rounded-lg border bg-white px-2.5 py-2 text-left text-sm text-gray-900 transition-colors ${checked ? 'border-blue-500 ring-1 ring-blue-500' : 'border-gray-200 hover:border-blue-300'}`}>
              <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-400 bg-white'}`}>{checked && <FiCheck size={12} />}</span>
              <span className="min-w-0 flex-1 break-words">{exam.title}</span>
              {lessonIds.includes(exam.lesson) && <span className="shrink-0 text-xs leading-5 text-gray-500">Của bài học</span>}
            </button>;
          })}
          {matches.length > RESULT_LIMIT && <p className="pt-1 text-center text-xs text-gray-500">Còn {matches.length - RESULT_LIMIT} bài nữa, gõ tên để tìm.</p>}
          {!matches.length && <p className="p-3 text-center text-sm text-gray-500">{loading ? 'Đang tải bài tập…' : 'Không có bài tập phù hợp.'}</p>}
        </div>
      </div>}
    </div>
  );
}
