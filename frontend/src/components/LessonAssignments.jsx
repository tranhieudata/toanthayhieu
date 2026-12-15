import { useEffect, useState } from 'react';
import { FiEdit2, FiEye, FiLayers, FiPlus, FiTrash2 } from 'react-icons/fi';
import api from '../api/axios';
import AdminExamPreview from './AdminExamPreview';

export default function LessonAssignments({ lessonId, classId, onCreate, onEdit, onDelete, onOpenExam }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError(false);
    setItems(null);
    Promise.all([
      api.get(`/lessons/${lessonId}/assignments`, { params: { classId }, signal }),
      api.get('/exercises', { params: { lesson: lessonId }, signal }),
    ]).then(([{ data: { exams, homeworks } }, { data: exercises }]) => {
      if (signal.aborted) return;
      const byExam = new Map(exams.map(exam => [exam._id, { ...exam, assigned: [] }]));
      const standalone = [];
      for (const homework of homeworks) {
        const exam = byExam.get(homework.sourceExam);
        if (exam) exam.assigned.push(homework);
        else standalone.push(homework);
      }
      setItems({ exams: [...byExam.values()], standalone, exercises, count: exams.length + standalone.length + exercises.length });
    }).catch(() => { if (!signal.aborted) setError(true); });
    return () => controller.abort();
  }, [lessonId, classId, attempt]);

  function homeworkLink(homework, examTitle) {
    return (
      <a key={homework._id} href={`/admin/homeworks?homeworkId=${homework._id}`} target="_blank" rel="noreferrer"
        className="block break-words text-sm text-blue-700 hover:underline">
        {examTitle === homework.title ? 'Bài đã giao' : homework.title}{homework.class?.name && ` · ${homework.class.name}`}
      </a>
    );
  }

  return (
    <section className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold text-gray-900">
          <FiLayers /> Bài tập{items && ` (${items.count})`}
        </h3>
        {onCreate && <button type="button" onClick={onCreate} className="btn-primary flex items-center gap-1 text-xs">
          <FiPlus /> Tạo bài tập
        </button>}
      </div>
      {error ? <p role="alert">Không tải được bài tập. <button type="button" className="text-blue-700 underline" onClick={() => setAttempt(n => n + 1)}>Thử lại</button></p>
        : !items ? <p role="status">Đang tải bài tập…</p>
        : !items.count && <p className="text-gray-500">Chưa có bài tập nào.</p>}
      {items?.exams.map(exam => (
        <div key={exam._id} className="space-y-1 rounded-lg border p-2">
          <button type="button" onClick={() => onOpenExam ? onOpenExam(exam._id) : setPreview(exam)} className="flex w-full items-center justify-between gap-2 text-left">
            <span className="min-w-0 break-words font-medium">{exam.title}</span>
            <span className="flex shrink-0 items-center gap-1 text-xs text-blue-700"><FiEye /> Xem đề</span>
          </button>
          {exam.assigned.map(homework => homeworkLink(homework, exam.title))}
        </div>
      ))}
      {items?.standalone.map(homework => homeworkLink(homework))}
      {items?.exercises.map(ex => (
        <div key={ex._id} className="flex items-center justify-between gap-2 rounded-lg border p-2">
          <div className="min-w-0 break-words">
            <p className="font-medium">{ex.title}</p>
            <p className="text-xs text-gray-500">{ex.questions?.length || 0} câu · {ex.timeLimit} phút · Đạt {ex.passingScore}%</p>
          </div>
          {onEdit && <div className="flex gap-1">
            <button type="button" aria-label="Sửa bài tập" onClick={() => onEdit(ex)} className="p-1 text-blue-600"><FiEdit2 /></button>
            <button type="button" aria-label="Xóa bài tập" onClick={() => onDelete(ex._id)} className="p-1 text-red-500"><FiTrash2 /></button>
          </div>}
        </div>
      ))}
      {preview && <AdminExamPreview examId={preview._id} title={preview.title} onClose={() => setPreview(null)} />}
    </section>
  );
}
