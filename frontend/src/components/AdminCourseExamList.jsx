import { Link } from 'react-router-dom';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { FiMenu, FiToggleLeft, FiToggleRight } from 'react-icons/fi';
import api from '../api/axios';
import ExamInlinePreview from './ExamInlinePreview';

const scheduleFormatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export default function AdminCourseExamList({ courseId, exams, loading, error, openedExam, onOpen, onRemoved, onVisibilityChanged, moving, onMove }) {
  const [removing, setRemoving] = useState(null);
  const [updatingVisibility, setUpdatingVisibility] = useState(null);
  const [dragExamId, setDragExamId] = useState(null);
  const canReorder = exams.length > 1 && !moving && !removing;

  async function toggleVisibility(examId, isVisible) {
    setUpdatingVisibility(examId);
    try {
      const { data } = await api.put(`/courses/${courseId}/exams/${examId}/visibility`, { isVisible: !isVisible });
      onVisibilityChanged(examId, data.isVisible);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không cập nhật được hiển thị đề.');
    } finally {
      setUpdatingVisibility(null);
    }
  }

  async function removeExam(examId) {
    setRemoving(examId);
    try {
      await api.delete(`/courses/${courseId}/exams/${examId}`);
      onRemoved(examId);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không gỡ được đề khỏi khóa học.');
    } finally {
      setRemoving(null);
    }
  }
  if (loading) return <p role="status" className="p-4 text-sm text-gray-500">Đang tải đề…</p>;
  if (error) return <p role="alert" className="p-4 text-sm text-red-600">Không tải được danh sách đề.</p>;
  if (!exams.length) return <p className="card p-8 text-center text-gray-500">Khóa học chưa có đề.</p>;

  return (
    <ol className="space-y-2">
      {exams.map((exam, index) => {
        const schedules = (exam.classSchedules || []).filter(schedule => schedule.class);
        const isVisible = exam.isVisible !== false;
        return (
          <li key={exam._id} className={`card group p-4 transition-shadow hover:shadow-md ${dragExamId === exam._id ? 'opacity-50 ring-2 ring-blue-300' : ''}`}
            draggable={canReorder}
            onDragStart={event => {
              if (!canReorder || event.target.closest?.('a, [data-exam-preview]')) {
                event.preventDefault();
                return;
              }
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', exam._id);
              setDragExamId(exam._id);
            }}
            onDragOver={event => { if (canReorder && dragExamId) event.preventDefault(); }}
            onDrop={event => {
              if (!canReorder || !dragExamId) return;
              event.preventDefault();
              setDragExamId(null);
              onMove(exams.findIndex(item => item._id === dragExamId), index);
            }}
            onDragEnd={() => setDragExamId(null)}>
            <div className="flex flex-wrap items-start gap-3">
              <button type="button" draggable={canReorder} disabled={!canReorder} title="Kéo để sắp xếp thứ tự"
                aria-label={`Di chuyển ${exam.title}. Dùng phím mũi tên lên hoặc xuống.`}
                onKeyDown={event => {
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                  event.preventDefault();
                  onMove(index, index + (event.key === 'ArrowUp' ? -1 : 1));
                }}
                className="shrink-0 cursor-grab rounded-lg p-2 text-gray-400 group-hover:text-gray-600 disabled:cursor-default disabled:text-gray-200">
                <FiMenu size={18} aria-hidden="true" />
              </button>
            <div className="min-w-0 flex-1">
              <h2 className="flex items-start gap-2 break-words font-semibold text-gray-900">
                <span aria-hidden="true" className="shrink-0 tabular-nums text-gray-500">{index + 1}.</span> {exam.title}
              </h2>
              {schedules.length ? (
                <ul className="mt-2 space-y-1 text-sm text-gray-600">
                  {schedules.map(({ class: group, startDate, endDate }, index) => (
                    <li key={`${group._id}-${index}`} className="flex flex-wrap gap-x-3">
                      <span className="font-medium">{group.name}</span>
                      {startDate && <span>Mở {scheduleFormatter.format(new Date(startDate))}</span>}
                      {endDate && <span>Đóng {scheduleFormatter.format(new Date(endDate))}</span>}
                      {!startDate && !endDate && <span>Không giới hạn thời gian</span>}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-sm text-gray-500">Đề tự luyện trong khóa học</p>}
            </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" role="switch" aria-checked={isVisible} aria-label={`Hiển thị ${exam.title} cho học sinh`}
                  title={isVisible ? 'Đang bật – Nhấn để tắt' : 'Đang tắt – Nhấn để bật'}
                  disabled={Boolean(updatingVisibility) || removing === exam._id}
                  onClick={() => toggleVisibility(exam._id, isVisible)}
                  className={`rounded-lg p-2 text-xl disabled:opacity-60 ${isVisible ? 'text-green-500 hover:text-green-700 hover:bg-green-50' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'}`}>
                  {isVisible ? <FiToggleRight size={20} aria-hidden="true" /> : <FiToggleLeft size={20} aria-hidden="true" />}
                </button>
                <button type="button" onClick={() => onOpen(openedExam === exam._id ? null : exam._id)} aria-expanded={openedExam === exam._id} className="btn-secondary text-sm">
                  {openedExam === exam._id ? 'Ẩn nội dung' : 'Xem nội dung'}
                </button>
                <Link to={`/admin/exams/${exam._id}/edit?course=${courseId}`} className="btn-secondary text-sm">Sửa đề</Link>
                <button type="button" onClick={() => removeExam(exam._id)} disabled={moving || Boolean(removing) || updatingVisibility === exam._id} className="px-2 py-1 text-sm font-medium text-red-700 hover:underline disabled:opacity-60">
                  {removing === exam._id ? 'Đang gỡ…' : 'Gỡ khỏi khóa học'}
                </button>
              </div>
            </div>
            {openedExam === exam._id && <div data-exam-preview className="mt-4 border-t pt-4"><ExamInlinePreview key={exam._id} examId={exam._id} courseId={courseId} isAdmin /></div>}
          </li>
        );
      })}
    </ol>
  );
}
