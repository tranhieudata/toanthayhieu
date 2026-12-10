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
  const [adding, setAdding] = useState('');
  const [error, setError] = useState('');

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

  async function addExam(examId) {
    setAdding(examId);
    setError('');
    try {
      const { data } = await api.put(`/courses/${courseId}/exams/${examId}`);
      onAdded(data);
    } catch (err) {
      setError(err.response?.data?.message || 'Không thêm được đề vào khóa học.');
    } finally {
      setAdding('');
    }
  }

  const addedIds = new Set(addedExams.map(exam => exam._id));
  const availableExams = exams?.filter(exam => !addedIds.has(exam._id));
  const availableGrades = new Set(availableExams?.map(examGradeNumber));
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
          <button type="button" className="rounded p-2 hover:bg-gray-100" disabled={Boolean(adding)} onClick={onClose} aria-label="Đóng"><FiX /></button>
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
        </div>
        <div className="min-h-0 overflow-y-auto px-4 sm:px-5">
          {matches === null && !error && <p role="status" className="py-6 text-sm text-gray-500">Đang tải đề…</p>}
          {matches?.length === 0 && <p className="py-6 text-sm text-gray-500">{search.trim() || gradeFilter ? 'Không tìm thấy đề phù hợp.' : 'Không còn đề nào để thêm.'}</p>}
          <ul className="divide-y">
            {matches?.map(exam => (
              <li key={exam._id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="break-words font-medium">{exam.title}</p>
                  <p className="flex flex-wrap gap-x-2 text-xs text-gray-500">
                    <span>{exam.isTemplate ? 'Ngân hàng đề' : exam.course?.title || 'Đề kiểm tra'}</span>
                    {examGradeNumber(exam) && <span>Khối {examGradeNumber(exam)}</span>}
                  </p>
                </div>
                <button type="button" onClick={() => addExam(exam._id)} disabled={Boolean(adding)}
                  className="btn-secondary shrink-0 text-sm disabled:opacity-60" aria-label={`Thêm ${exam.title}`}>
                  {adding === exam._id ? 'Đang thêm…' : 'Thêm'}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-2 flex justify-end border-t px-4 py-3 sm:px-5">
          {!adding && <Link to={`/admin/exams/new?course=${courseId}`} className="flex items-center gap-2 text-sm font-medium text-blue-700 hover:underline"><FiPlus /> Tạo đề mới</Link>}
        </div>
      </div>
    </dialog>
  );
}
