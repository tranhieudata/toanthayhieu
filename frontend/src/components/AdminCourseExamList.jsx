import { useState } from 'react';
import toast from 'react-hot-toast';
import { FiMenu, FiToggleLeft, FiToggleRight } from 'react-icons/fi';
import api from '../api/axios';
import AdminExamActions from './AdminExamActions';
import AdminExamPreview from './AdminExamPreview';

const scheduleFormatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export default function AdminCourseExamList({ courseId, exams, loading, error, onRemoved, onVisibilityChanged, moving, onMove }) {
  const [preview, setPreview] = useState(null);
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

  async function removeExam(examId, permanently = false) {
    if (permanently && !window.confirm('Xóa đề này khỏi ngân hàng đề và tất cả khóa học? Tất cả kết quả làm bài liên quan cũng sẽ bị xóa.')) return;
    setRemoving(examId);
    try {
      const path = permanently ? `/exams/${examId}` : `/courses/${courseId}/exams/${examId}`;
      await api.delete(path);
      setPreview(current => current?._id === examId ? null : current);
      onRemoved(examId, permanently);
      toast.success(permanently ? 'Đã xóa đề kiểm tra.' : 'Đã gỡ đề khỏi khóa học.');
    } catch (err) {
      toast.error(err.response?.data?.message || (permanently ? 'Không xóa được đề.' : 'Không gỡ được đề khỏi khóa học.'));
    } finally {
      setRemoving(null);
    }
  }
  if (loading) return <p role="status" className="p-4 text-sm text-gray-500">Đang tải đề…</p>;
  if (error) return <p role="alert" className="p-4 text-sm text-red-600">Không tải được danh sách đề.</p>;
  if (!exams.length) return <p className="card p-8 text-center text-gray-500">Khóa học chưa có đề.</p>;

  return (
    <>
      <ol className="divide-y divide-gray-100 rounded-xl bg-white shadow-sm">
        {exams.map((exam, index) => {
          const schedules = (exam.classSchedules || []).filter(schedule => schedule.class);
          const isVisible = exam.isVisible !== false;
          const removeDisabled = moving || Boolean(removing) || updatingVisibility === exam._id;
          return (
            <li key={exam._id} className={`group px-3 py-2 hover:bg-blue-50/60 ${dragExamId === exam._id ? 'opacity-50 ring-2 ring-inset ring-blue-300' : ''}`}
              draggable={canReorder}
              onDragStart={event => {
                if (!canReorder || event.target.closest?.('a, summary, button:not([data-reorder-handle]), [data-exam-controls]')) {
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
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <button type="button" data-reorder-handle draggable={canReorder} disabled={!canReorder} title="Kéo để sắp xếp thứ tự"
                  aria-label={`Di chuyển ${exam.title}. Dùng phím mũi tên lên hoặc xuống.`}
                  onKeyDown={event => {
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                    event.preventDefault();
                    onMove(index, index + (event.key === 'ArrowUp' ? -1 : 1));
                  }}
                  className="shrink-0 cursor-grab rounded-lg p-2 text-gray-400 group-hover:text-gray-600 disabled:cursor-default disabled:text-gray-200">
                  <FiMenu size={18} aria-hidden="true" />
                </button>
                <span aria-hidden="true" className="shrink-0 text-xs tabular-nums text-gray-400">{index + 1}</span>
                <div className="min-w-0 flex-1 basis-36">
                  <button type="button" aria-haspopup="dialog" onClick={() => setPreview(exam)} title={exam.title}
                    className="break-words text-left text-sm font-medium text-gray-900 hover:text-blue-700 focus-visible:outline-blue-500">
                    {exam.title}
                  </button>
                  {schedules.length ? (
                    <ul className="mt-1 space-y-1 text-xs text-gray-600">
                      {schedules.map(({ class: group, startDate, endDate }, index) => (
                        <li key={`${group._id}-${index}`} className="flex flex-wrap gap-x-3">
                          <span className="font-medium">{group.name}</span>
                          {startDate && <span>Mở {scheduleFormatter.format(new Date(startDate))}</span>}
                          {endDate && <span>Đóng {scheduleFormatter.format(new Date(endDate))}</span>}
                          {!startDate && !endDate && <span>Không giới hạn thời gian</span>}
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-1 text-xs text-gray-500">Đề tự luyện trong khóa học</p>}
                </div>
                <div data-exam-controls className="ml-auto flex shrink-0 items-center gap-2">
                  <button type="button" role="switch" aria-checked={isVisible} aria-label={`Hiển thị ${exam.title} cho học sinh`}
                    title={isVisible ? 'Đang bật – Nhấn để tắt' : 'Đang tắt – Nhấn để bật'}
                    disabled={Boolean(updatingVisibility) || removing === exam._id}
                    onClick={() => toggleVisibility(exam._id, isVisible)}
                    className={`rounded-lg p-2 text-xl disabled:opacity-60 ${isVisible ? 'text-green-500 hover:text-green-700 hover:bg-green-50' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'}`}>
                    {isVisible ? <FiToggleRight size={20} aria-hidden="true" /> : <FiToggleLeft size={20} aria-hidden="true" />}
                  </button>
                  <AdminExamActions exam={exam} onView={() => setPreview(exam)} editTo={`/admin/exams/${exam._id}/edit?course=${courseId}`}
                    onRemove={() => removeExam(exam._id)} removeDisabled={removeDisabled}
                    onDelete={() => removeExam(exam._id, true)} deleteDisabled={removeDisabled} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {preview && <AdminExamPreview key={preview._id} examId={preview._id} title={preview.title} onClose={() => setPreview(null)} />}
    </>
  );
}
