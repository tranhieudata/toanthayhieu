import { useEffect, useState } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { FiBookOpen, FiClipboard, FiClock, FiPlay, FiLock, FiCheckCircle, FiAlertCircle } from 'react-icons/fi';
import { lessonSections } from '../utils/lessonSections';
import GradeCover from '../components/GradeCover';
import { gradeNumber } from '../utils/classGrade';
import CourseStudentExamList from '../components/CourseStudentExamList';

async function loadCourseList(path, params, signal) {
  try {
    const { data } = await api.get(path, { params, signal });
    return { items: data, status: 200 };
  } catch (error) {
    return { items: [], status: error.response?.status || 0 };
  }
}

export default function CourseDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { user, isAdmin } = useAuth();
  const [view, setView] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setView(null);

    async function load() {
      const empty = { items: [], status: 401 };
      try {
        const [courseResponse, lessons, exams] = await Promise.all([
          api.get(`/courses/${id}`, { signal }),
          user ? loadCourseList('/lessons', { course: id }, signal) : empty,
          user ? loadCourseList(isAdmin ? '/exams' : '/exams/student', { courseId: id, ...(isAdmin && { summary: true }) }, signal) : empty,
        ]);
        if (signal.aborted) return;
        const hasAccess = isAdmin || lessons.status === 200 || exams.status === 200;
        let accessPending = false;
        if (user && !hasAccess && (lessons.status === 403 || exams.status === 403)) {
          const { items } = await loadCourseList('/class-enrollments/my', {}, signal);
          accessPending = items.some(enrollment => enrollment.status === 'pending' &&
            enrollment.class?.courses?.some(course => (course._id || course) === id));
        }
        if (!signal.aborted) setView({ id, course: courseResponse.data, lessons, exams, hasAccess, accessPending });
      } catch (error) {
        if (!signal.aborted) setView({ id, error: error.response?.status === 404 ? 'Không tìm thấy khóa học' : 'Không tải được khóa học' });
      }
    }

    load();
    return () => controller.abort();
  }, [id, user, isAdmin]);

  if (view?.id !== id) return <div role="status" aria-label="Đang tải khóa học" className="min-h-screen flex items-center justify-center"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" /></div>;
  if (view.error) return <div role="alert" className="min-h-screen flex items-center justify-center text-gray-500">{view.error}</div>;

  const { course, lessons, exams, hasAccess, accessPending } = view;
  const hasLessons = lessons.items.length > 0;
  const visibleExams = exams.items.filter(exam => exam.isVisible !== false);
  const hasExams = visibleExams.length > 0;
  const showExams = hasExams && (!hasLessons || searchParams.get('tab') === 'exams');
  const listsFailed = user && [lessons, exams].some(list => list.status === 0 || list.status >= 500);

  return (
    <div className="min-h-screen">
      <Navbar />
      {/* Hero */}
      <div className="site-theme-surface py-10 px-4">
        <div className="max-w-5xl mx-auto grid md:grid-cols-3 gap-8">
          <div className="md:col-span-2">
            {course.level && (
              <span className={`text-xs px-2 py-1 rounded-full font-medium ${course.level.bgColor} ${course.level.textColor}`}>{course.level.name}</span>
            )}
            <h1 className="text-3xl font-bold mt-3 mb-4">{course.title}</h1>
            <p className="text-gray-300 mb-4">{course.description}</p>
            <div className="flex flex-wrap gap-4 text-sm text-gray-400">
              {hasLessons && <span className="flex items-center gap-1"><FiBookOpen /> {lessons.items.length} bài học</span>}
              {hasExams && <span className="flex items-center gap-1"><FiClipboard /> {visibleExams.length} đề</span>}
              <span className="flex items-center gap-1"><FiClock /> {course.duration || 'Linh hoạt'}</span>
            </div>
          </div>
          <div className="card p-6 text-gray-900">
            <GradeCover grade={gradeNumber(course.level) ?? gradeNumber({ name: course.title?.replace(/^toán\s*/i, '') })} image={course.thumbnail} className="mb-4 h-40 w-full rounded-lg" />
            {isAdmin ? (
              <div className="flex items-center gap-2 text-green-600 font-semibold">
                <FiCheckCircle /> Admin đang xem như học sinh
              </div>
            ) : hasAccess ? (
              <div className="flex items-center gap-2 text-green-600 font-semibold">
                <FiCheckCircle /> Đã được vào lớp học
              </div>
            ) : accessPending ? (
              <div className="flex items-center gap-2 text-yellow-600 font-semibold">
                <FiAlertCircle /> Đơn đăng ký đang chờ duyệt
              </div>
            ) : (
              <div>
                <p className="text-sm text-gray-500 mb-3">Bạn cần đăng ký và được duyệt vào lớp học có khóa này để học.</p>
                <Link to="/classes" className="btn-primary block text-center">Đăng ký lớp học</Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-5xl mx-auto px-4 py-8">
        {hasLessons && hasExams && (
          <nav aria-label="Nội dung khóa học" className="mb-5 flex flex-wrap gap-2">
            <Link to="?tab=lessons" aria-current={!showExams ? 'page' : undefined} className={!showExams ? 'btn-primary' : 'btn-secondary'}>Bài học ({lessons.items.length})</Link>
            <Link to="?tab=exams" aria-current={showExams ? 'page' : undefined} className={showExams ? 'btn-primary' : 'btn-secondary'}>Đề luyện tập ({visibleExams.length})</Link>
          </nav>
        )}
        {listsFailed && <p role="alert" className="mb-4 text-sm text-red-600">Một phần nội dung chưa tải được. Vui lòng tải lại trang.</p>}
        {showExams ? (
          <section aria-label="Đề luyện tập">
            {!hasLessons && <h2 className="mb-4 text-xl font-bold">Đề luyện tập ({visibleExams.length})</h2>}
            <CourseStudentExamList exams={visibleExams} courseId={id} isAdmin={isAdmin} />
          </section>
        ) : hasLessons ? (
          <div>
            {!hasExams && <h2 className="mb-4 text-xl font-bold">Bài học ({lessons.items.length})</h2>}
            {lessonSections(lessons.items).map(section => <section key={section.key} aria-label={section.label} className="mb-8">
            <h3 className="mb-3 text-lg font-bold text-gray-900">{section.label} <span className="ml-1 text-sm font-normal text-gray-500">{section.lessons.length} bài</span></h3>
            {!section.lessons.length && <p className="text-sm text-gray-500">Chưa có bài học được mở trong phần này.</p>}
            <div className="space-y-2">
              {section.lessons.map((lesson, idx) => (
                <div key={lesson._id} className="flex items-center gap-3 p-4 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors">
                  <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold flex-shrink-0">{idx + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 break-words">{lesson.title}</p>
                    {lesson.duration && <p className="text-xs text-gray-400">{lesson.duration} phút</p>}
                  </div>
                  <Link
                    to={`/lessons/${lesson._id}`}
                    className="flex items-center gap-1 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 px-3 py-1.5 rounded-lg transition-colors flex-shrink-0"
                  >
                    <FiPlay size={12} /> Học
                  </Link>
                </div>
              ))}
            </div>
            </section>)}
          </div>
        ) : hasAccess ? (
          !listsFailed && <p className="card p-8 text-center text-gray-600">Khóa học chưa có bài học hoặc đề được mở cho bạn.</p>
        ) : !listsFailed && (
          <div className="text-center py-16 card">
            <FiLock className="text-4xl text-gray-300 mx-auto mb-3" />
            <p className="text-gray-600 font-medium mb-1">Nội dung bị khóa</p>
            <p className="text-gray-400 text-sm mb-4">
              {!user
                ? 'Vui lòng đăng nhập để xem nội dung'
                : accessPending
                ? 'Đơn đăng ký lớp học của bạn đang chờ admin xét duyệt'
                : 'Bạn cần được admin duyệt vào lớp học có khóa này'}
            </p>
            {!user ? (
              <Link to="/login" className="btn-primary">Đăng nhập</Link>
            ) : !hasAccess && !accessPending ? (
              <Link to="/classes" className="btn-primary">Đăng ký lớp học</Link>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
