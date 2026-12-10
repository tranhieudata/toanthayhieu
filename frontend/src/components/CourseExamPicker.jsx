import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiPlus, FiSearch, FiX } from 'react-icons/fi';
import api from '../api/axios';
import { examGradeNumber, filterAndSortExams } from '../utils/examList';

export default function CourseExamPicker({ courseId, addedExams, onAdded, onClose }) {
  const dialog = useRef(null);
  const searchInput = useRef(null);
  const [exams, setExams] = useState(null);
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    searchInput.current.focus();
    const controller = new AbortController();
    api.get('/exams', { params: { picker: true }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setExams(data); })
      .catch(() => { if (!controller.signal.aborted) setError('Không tải được danh sách đề.'); });
    return () => { controller.abort(); element.close(); };
  }, []);

  function toggleExam(examId) {
    setSelectedIds(previous => {
      const next = new Set(previous);
      if (next.has(examId)) next.delete(examId);
      else next.add(examId);
      return next;
    });
  }

  async function addSelectedExams() {
    if (adding || !selectedIds.size) return;
    setAdding(true);
    setError('');
    setFeedback('');
    const added = [];
    const failed = new Set();
    try {
      // The API appends each exam. Save in selection order so the course list matches it.
      for (const examId of selectedIds) {
        try {
          const { data } = await api.put(`/courses/${courseId}/exams/${examId}`);
          added.push(data);
        } catch {
          failed.add(examId);
        }
      }
      setSelectedIds(failed);
      if (added.length) {
        onAdded(added);
        setFeedback(`Đã thêm ${added.length} đề vào khóa học.`);
      }
      if (failed.size) setError(`Chưa thêm được ${failed.size} đề. Bấm thêm để thử lại các đề còn chọn.`);
    } finally {
      setAdding(false);
    }
  }

  const addedIds = new Set(addedExams.map(exam => exam._id));
  const availableExams = exams?.filter(exam => !addedIds.has(exam._id));
  const availableGrades = new Set(exams?.map(examGradeNumber));
  const grades = [...availableGrades].filter(grade => grade !== null).sort((a, b) => a - b);
  const matches = availableExams ? filterAndSortExams(availableExams.filter(exam => {
    if (!gradeFilter) return true;
    const grade = examGradeNumber(exam);
    return gradeFilter === 'unassigned' ? grade === null : grade === Number(gradeFilter);
  }), search) : null;

  return (
    <dialog ref={dialog} aria-labelledby="course-exam-picker-title"
      className="card m-auto max-h-[85dvh] w-11/12 max-w-xl p-0 text-gray-900 shadow-xl backdrop:bg-slate-900/60"
      onCancel={event => { event.preventDefault(); if (!adding) onClose(); }}>
      <div className="flex max-h-[85dvh] flex-col">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <h2 id="course-exam-picker-title" className="text-lg font-bold">Thêm đề vào khóa học</h2>
          <button type="button" className="rounded p-2 hover:bg-gray-100" disabled={adding} onClick={onClose} aria-label="Đóng"><FiX /></button>
        </div>
        <div className="space-y-2 px-4 py-3 sm:px-5">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <div className="relative">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input ref={searchInput} type="search" value={search} onChange={event => setSearch(event.target.value)}
                aria-label="Tìm theo tên đề" placeholder="Tìm theo tên đề…" className="input-field pl-9" />
            </div>
            <select aria-label="Lọc theo khối" value={gradeFilter} onChange={event => setGradeFilter(event.target.value)} className="input-field">
              <option value="">Tất cả khối</option>
              {grades.map(grade => <option key={grade} value={grade}>Khối {grade}</option>)}
              {availableGrades.has(null) && <option value="unassigned">Chưa có khối</option>}
            </select>
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          {feedback && <p role="status" className="text-sm text-green-700">{feedback}</p>}
        </div>
        <div className="min-h-0 overflow-y-auto px-4 sm:px-5">
          {matches === null && !error && <p role="status" className="py-6 text-sm text-gray-500">Đang tải đề…</p>}
          {matches?.length === 0 && <p className="py-6 text-sm text-gray-500">{search.trim() || gradeFilter ? 'Không tìm thấy đề phù hợp.' : 'Không còn đề nào để thêm.'}</p>}
          <ul className="divide-y">
            {matches?.map(exam => (
              <li key={exam._id}>
                <label className="flex cursor-pointer items-center gap-3 py-3">
                  <input type="checkbox" checked={selectedIds.has(exam._id)} disabled={adding}
                    onChange={() => toggleExam(exam._id)} className="h-4 w-4 shrink-0 accent-blue-600" />
                  <span className="min-w-0">
                    <span className="block break-words font-medium">{exam.title}</span>
                    <span className="flex flex-wrap gap-x-2 text-xs text-gray-500">
                      <span>{exam.isTemplate ? 'Ngân hàng đề' : exam.course?.title || 'Đề kiểm tra'}</span>
                      {examGradeNumber(exam) && <span>Khối {examGradeNumber(exam)}</span>}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-5">
          {!adding && <Link to={`/admin/exams/new?course=${courseId}`} className="flex items-center gap-2 text-sm font-medium text-blue-700 hover:underline"><FiPlus /> Tạo đề mới</Link>}
          <button type="button" onClick={addSelectedExams} disabled={adding || !selectedIds.size} className="btn-primary ml-auto text-sm disabled:opacity-60">
            {adding ? 'Đang thêm…' : selectedIds.size ? `Thêm ${selectedIds.size} đề` : 'Thêm đề đã chọn'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
