import { Link } from 'react-router-dom';
import { useState } from 'react';
import { getExamTimeStatus, formatExamTime } from '../utils/examList';
import ExamInlinePreview from './ExamInlinePreview';

function ExamAction({ exam, courseId, isAdmin, timeStatus }) {
  if (isAdmin) return <Link to={`/admin/exams/${exam._id}/edit?course=${courseId}`} className="btn-secondary text-sm">Sửa đề</Link>;
  if (exam.practiceOnly) return <span className="text-sm font-medium text-gray-600">Tự luyện</span>;

  const result = exam.myResult;
  if (timeStatus === 'upcoming') return <span className="text-sm font-medium text-amber-700">Chưa mở</span>;
  if (timeStatus === 'ended' && !result) return <span className="text-sm font-medium text-gray-500">Đã đóng</span>;
  const label = result?.status === 'graded' ? 'Xem kết quả' : result ? 'Chờ chấm' : 'Làm bài';
  const params = new URLSearchParams({ course: courseId, classId: exam.class._id });
  return <Link to={`/exams/${exam._id}?${params}`} className={`${result ? 'btn-secondary' : 'btn-primary'} text-sm`}>{label}</Link>;
}

export default function CourseStudentExamList({ exams, courseId, isAdmin }) {
  const [openExam, setOpenExam] = useState(null);
  return (
    <ol className="space-y-2">
      {exams.map((exam, index) => {
        const timeStatus = getExamTimeStatus(exam);
        const canPreview = isAdmin || timeStatus !== 'upcoming';
        return (
          <li key={exam._id} className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 basis-56">
              <h3 className="flex items-start gap-2 break-words font-semibold text-gray-900">
                <span aria-hidden="true" className="shrink-0 tabular-nums text-gray-500">{index + 1}.</span> {exam.title}
              </h3>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-gray-600">
                {exam.class?.name && <span>{exam.class.name}</span>}
                {exam.totalQuestions > 0 && <span>{exam.totalQuestions} câu</span>}
                {timeStatus === 'upcoming' && <span>Mở lúc {formatExamTime(exam.startDate)}</span>}
                {exam.endDate && <span>{timeStatus === 'ended' ? 'Đã đóng lúc' : 'Đóng lúc'} {formatExamTime(exam.endDate)}</span>}
                {exam.myResult?.status === 'graded' && exam.myResult.maxScore > 0 && (
                  <span className="font-medium">{exam.myResult.totalScore}/{exam.myResult.maxScore} điểm</span>
                )}
              </div>
            </div>
              <div className="flex flex-wrap items-center gap-2">
                {canPreview && <button type="button" className="btn-secondary text-sm" aria-expanded={openExam === exam._id}
                  onClick={() => setOpenExam(openExam === exam._id ? null : exam._id)}>
                  {openExam === exam._id ? 'Ẩn nội dung' : 'Xem nội dung'}
                </button>}
                <ExamAction exam={exam} courseId={courseId} isAdmin={isAdmin} timeStatus={timeStatus} />
              </div>
            </div>
            {canPreview && openExam === exam._id && <div className="mt-4 border-t pt-4">
              <ExamInlinePreview key={exam._id} examId={exam._id} courseId={courseId} classId={exam.class?._id} isAdmin={isAdmin} />
            </div>}
          </li>
        );
      })}
    </ol>
  );
}
