import { useEffect, useMemo, useState, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { FiBook, FiFileText, FiLayers, FiPlus, FiEdit2, FiTrash2, FiX, FiChevronRight, FiArrowLeft, FiDownload, FiEye, FiToggleLeft, FiToggleRight, FiPrinter, FiMenu, FiZap, FiExternalLink } from 'react-icons/fi';
import VN_MATH_CURRICULUM from '../../utils/vnMathCurriculum';
import { openAuthenticatedPage } from '../../utils/authSession';
import { gradeNumber } from '../../utils/classGrade';
import AdminCourseExamList from '../../components/AdminCourseExamList';
import CourseExamPicker from '../../components/CourseExamPicker';
import 'katex/dist/katex.min.css';
import katex from 'katex';

const emptyExercise = { title: '', description: '', lesson: '', timeLimit: 30, passingScore: 70, isPublished: false, questions: [] };
const emptyQ = { question: '', options: ['', '', '', ''], correctAnswer: 0, explanation: '' };
const emptyCourse = { title: '', description: '', level: '', thumbnail: '', duration: '', tags: [] };
const COURSES_PER_PAGE = 12;
const LESSONS_PER_PAGE = 20;

export default function AdminContentManager() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [courses, setCourses] = useState([]);
  const selectedCourseId = searchParams.get('course');
  const selectedCourse = courses.find(course => course._id === selectedCourseId);
  const [courseExams, setCourseExams] = useState({ courseId: null, items: [], loading: false, error: false });
  const [examPickerCourse, setExamPickerCourse] = useState(null);
  const [openedCourseExamId, setOpenedCourseExamId] = useState(null);
  const [movingCourseExam, setMovingCourseExam] = useState(false);
  const exams = courseExams.courseId === selectedCourseId ? courseExams.items : [];
  const [lessons, setLessons] = useState([]);
  const [exercises, setExercises] = useState([]);
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedTab === 'exams' || requestedTab !== 'lessons' && exams.length > 0 && lessons.length === 0 ? 'exams' : 'lessons';
  const [selectedLesson, setSelectedLesson] = useState(null);
  const [searchLesson, setSearchLesson] = useState('');
  const [coursePage, setCoursePage] = useState(1);
  const [lessonPage, setLessonPage] = useState(1);
  const [dragLessonId, setDragLessonId] = useState(null);
  const [curriculum, setCurriculum] = useState(VN_MATH_CURRICULUM);
  const [autoLessonTopic, setAutoLessonTopic] = useState('');
  const [autoLessonGrade, setAutoLessonGrade] = useState('');
  const [autoCreatingLesson, setAutoCreatingLesson] = useState(false);

  // Course form
  const [courseModal, setCourseModal] = useState(false);
  const [courseForm, setCourseForm] = useState(emptyCourse);
  const [editingCourseId, setEditingCourseId] = useState(null);
  const [classLevels, setClassLevels] = useState([]);

  // Exercise form
  const [exerciseModal, setExerciseModal] = useState(false);
  const [exerciseForm, setExerciseForm] = useState(emptyExercise);
  const [editExerciseId, setEditExerciseId] = useState(null);
  const [lessons4Ex, setLessons4Ex] = useState([]);

  const [loading, setLoading] = useState(false);

  // Render LaTeX khi popup bài học mở
  useEffect(() => {
    if (!selectedLesson?.content) return;
    const timer = setTimeout(() => {
      const rootEl = document.querySelector('.admin-lesson-content');
      if (!rootEl) return;

      // 1. Re-render mọi ql-formula từ data-value
      rootEl.querySelectorAll('.ql-formula').forEach(span => {
        const formula = span.getAttribute('data-value');
        if (!formula) return;
        try { span.innerHTML = katex.renderToString(formula.trim(), { throwOnError: false }); } catch {}
      });

      // 2. Walk text nodes tìm $...$ / $$...$$
      const contentEl = rootEl.querySelector('.ql-editor') || rootEl;
      const walker = document.createTreeWalker(
        contentEl,
        NodeFilter.SHOW_TEXT,
        {
          acceptNode(node) {
            let el = node.parentElement;
            while (el && el !== contentEl) {
              if (el.classList.contains('ql-formula') || el.classList.contains('katex') || el.classList.contains('katex-display'))
                return NodeFilter.FILTER_REJECT;
              el = el.parentElement;
            }
            return NodeFilter.FILTER_ACCEPT;
          },
        }
      );
      const textNodes = [];
      let node;
      while ((node = walker.nextNode())) {
        if (/\$/.test(node.textContent)) textNodes.push(node);
      }
      textNodes.forEach(textNode => {
        const text = textNode.textContent;
        if (!/\$/.test(text)) return;
        const html = text
          .replace(/\$\$([^$]+?)\$\$/g, (match, f) => {
            try { return katex.renderToString(f.trim(), { displayMode: true, throwOnError: false }); }
            catch { return match; }
          })
          .replace(/\$([^$\n]+?)\$/g, (match, f) => {
            if (!f.trim()) return match;
            try { return katex.renderToString(f.trim(), { throwOnError: false }); }
            catch { return match; }
          });
        if (html !== text) {
          const span = document.createElement('span');
          span.innerHTML = html;
          textNode.parentNode.replaceChild(span, textNode);
        }
      });
    }, 50);
    return () => clearTimeout(timer);
  }, [selectedLesson]);

  // Load courses helper
  const loadCourses = () => {
    api.get('/courses/admin/all').then(res => setCourses(res.data)).catch(() => setCourses([]));
  };

  // Load levels
  useEffect(() => {
    api.get('/levels').then(r => setClassLevels(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    api.get('/settings')
      .then(({ data }) => {
        if (data?.curriculum && Object.keys(data.curriculum).length > 0) setCurriculum(data.curriculum);
      })
      .catch(() => {});
  }, []);

  // Load courses
  useEffect(() => {
    loadCourses();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setLessons([]);
    setSelectedLesson(null);
    setExercises([]);
    setSearchLesson('');
    setLessonPage(1);
    setAutoLessonTopic('');
    setOpenedCourseExamId(null);
    if (!selectedCourseId) return;

    const controller = new AbortController();
    const { signal } = controller;
    setCourseExams({ courseId: selectedCourseId, items: [], loading: true, error: false });
    api.get('/lessons', { params: { course: selectedCourseId }, signal })
      .then(({ data }) => { if (!signal.aborted) setLessons(data); })
      .catch(() => { if (!signal.aborted) toast.error('Không tải được danh sách bài học'); });
    api.get('/exams', { params: { courseId: selectedCourseId, summary: true }, signal })
      .then(({ data }) => {
        if (!signal.aborted) setCourseExams({ courseId: selectedCourseId, items: data, loading: false, error: false });
      })
      .catch(() => {
        if (!signal.aborted) setCourseExams({ courseId: selectedCourseId, items: [], loading: false, error: true });
      });
    return () => controller.abort();
  }, [selectedCourseId]);

  const handleExamsAdded = (added) => {
    setCourseExams(current => {
      if (current.courseId !== selectedCourseId) return current;
      const byId = new Map(current.items.map(exam => [exam._id, exam]));
      added.forEach(exam => byId.set(exam._id, exam));
      return { ...current, items: [...byId.values()], error: false };
    });
  };

  const handleExamRemoved = examId => {
    setOpenedCourseExamId(current => current === examId ? null : current);
    setCourseExams(current => current.courseId === selectedCourseId
      ? { ...current, items: current.items.filter(item => item._id !== examId) }
      : current);
  };

  const handleExamVisibilityChanged = (examId, isVisible) => {
    setCourseExams(current => current.courseId === selectedCourseId
      ? { ...current, items: current.items.map(exam => exam._id === examId ? { ...exam, isVisible } : exam) }
      : current);
  };

  const handleMoveExam = async (fromIndex, toIndex) => {
    const previousOrder = exams.map(exam => exam._id);
    if (movingCourseExam || fromIndex === toIndex || fromIndex < 0 || toIndex < 0 ||
        fromIndex >= previousOrder.length || toIndex >= previousOrder.length) return;

    const examIds = [...previousOrder];
    const [moved] = examIds.splice(fromIndex, 1);
    examIds.splice(toIndex, 0, moved);
    setMovingCourseExam(true);
    try {
      const { data } = await api.put(`/courses/${selectedCourseId}/exams/order`, { previousOrder, examIds });
      const rank = new Map(data.examIds.map((examId, position) => [examId, position]));
      const positionOf = exam => rank.get(exam._id) ?? rank.size;
      setCourseExams(current => current.courseId === selectedCourseId
        ? { ...current, items: [...current.items].sort((left, right) => positionOf(left) - positionOf(right)) }
        : current);
      toast.success('Đã cập nhật thứ tự đề');
    } catch (err) {
      if (err.response?.status === 409) {
        const latest = await api.get('/exams', { params: { courseId: selectedCourseId, summary: true } }).catch(() => null);
        if (latest) setCourseExams(current => current.courseId === selectedCourseId ? { ...current, items: latest.data } : current);
      }
      toast.error(err.response?.data?.message || 'Không lưu được thứ tự đề.');
    } finally {
      setMovingCourseExam(false);
    }
  };

  useEffect(() => {
    if (!selectedCourse) return;
    const courseText = `${selectedCourse.level?.name || ''} ${selectedCourse.title || ''}`;
    const match = courseText.match(/(?:lớp|lop|khối|khoi)\s*(6|7|8|9|10|11|12)\b/i) || courseText.match(/\b(6|7|8|9|10|11|12)\b/);
    const nextGrade = match?.[1] && curriculum?.[match[1]] ? match[1] : Object.keys(curriculum || {})[0] || '';
    setAutoLessonGrade(nextGrade);
  }, [selectedCourse, curriculum]);

  // Load exercises when lesson selected
  useEffect(() => {
    if (selectedLesson) {
      api.get(`/exercises?lesson=${selectedLesson._id}`)
        .then(res => setExercises(res.data))
        .catch(() => setExercises([]));
    }
  }, [selectedLesson]);

  // Course operations
  const openCreateCourse = () => {
    setCourseForm(emptyCourse);
    setEditingCourseId(null);
    setCourseModal(true);
  };

  const handleEditCourse = (course) => {
    setCourseForm({
      title: course.title || '',
      description: course.description || '',
      level: course.level?._id || course.level || '',
      thumbnail: course.thumbnail || '',
      duration: course.duration || '',
      tags: course.tags || [],
    });
    setEditingCourseId(course._id);
    setCourseModal(true);
  };

  const handleCourseSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = { ...courseForm, level: courseForm.level || null };
      if (editingCourseId) {
        await api.put(`/courses/${editingCourseId}`, payload);
        toast.success('Cập nhật khóa học thành công');
      } else {
        const { data: course } = await api.post('/courses', payload);
        setCourses(previous => [course, ...previous.filter(item => item._id !== course._id)]);
        setSearchParams({ course: course._id });
        toast.success('Tạo khóa học thành công');
      }
      setCourseModal(false);
      setCourseForm(emptyCourse);
      setEditingCourseId(null);
      loadCourses();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCourse = async (id) => {
    if (!confirm('Xóa khóa học này? Tất cả bài học và bài tập sẽ bị xóa')) return;
    try {
      await api.delete(`/courses/${id}`);
      toast.success('Xóa khóa học thành công');
      loadCourses();
      if (selectedCourseId === id) setSearchParams({});
    } catch (err) {
      toast.error(err.response?.data?.message || 'Xóa thất bại');
    }
  };

  // Lesson operations
  const openCreateLesson = () => {
    navigate(`/admin/lessons/new?course=${selectedCourse._id}`);
  };

  const openEditLesson = (lesson) => {
    navigate(`/admin/lessons/${lesson._id}/edit`);
  };

  const openCourseAsStudent = (courseId) => {
    openAuthenticatedPage(`/courses/${courseId}`);
  };

  const openLessonAsStudent = (lessonId) => {
    openAuthenticatedPage(`/lesson/${lessonId}`);
  };

  const handleDeleteLesson = async (id) => {
    if (!confirm('Xóa bài học này?')) return;
    try {
      await api.delete(`/lessons/${id}`);
      toast.success('Xóa thành công');
      api.get(`/lessons?course=${selectedCourse._id}`).then(res => setLessons(res.data));
      setSelectedLesson(null);
      setExercises([]);
    } catch {
      toast.error('Xóa thất bại');
    }
  };

  const handleToggleLesson = async (e, id) => {
    e.stopPropagation();
    try {
      const res = await api.patch(`/lessons/${id}/toggle`);
      setLessons(prev => prev.map(l => l._id === id ? res.data : l));
      toast.success(res.data.isPublished ? 'Đã bật hiển thị' : 'Đã tắt hiển thị');
    } catch { toast.error('Không thể thay đổi trạng thái'); }
  };

  const handlePrintLesson = () => {
    if (!selectedLesson) return;
    if (!selectedLesson.content) return toast.error('Bài học chưa có nội dung để in');

    const printableContent = renderLessonContentHtml(selectedLesson.content);
    const headAssets = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map(node => node.outerHTML)
      .join('');
    const w = window.open('', '_blank', 'width=900,height=720');
    if (!w) return toast.error('Trình duyệt đang chặn cửa sổ in');

    w.document.write(`
      <html>
        <head>
          <title>${escapeHtml(selectedLesson.title || 'Bài học')}</title>
          ${headAssets}
          <style>
            @page{margin:18mm 14mm 14mm}
            body{font-family:Arial,sans-serif;color:#111827;padding:32px;font-size:15px;line-height:1.7}
            h1{font-size:22px;margin:0 0 4px;text-align:center}
            .print-meta{text-align:center;color:#6b7280;font-size:13px;margin-bottom:24px}
            .admin-lesson-content{max-width:800px;margin:0 auto}
            .admin-lesson-content .ql-editor{padding:0;border:none}
            .admin-lesson-content img,.admin-lesson-content table,.katex-display{page-break-inside:avoid}
            .katex-display{overflow-x:visible}
            @media print{body{padding:18px}.admin-lesson-content{max-width:none}}
          </style>
        </head>
        <body>
          <h1>${escapeHtml(selectedLesson.title || 'Bài học')}</h1>
          <div class="print-meta">${escapeHtml(selectedCourse?.title || '')}</div>
          <div class="admin-lesson-content">
            <div class="ql-editor">${printableContent}</div>
          </div>
        </body>
      </html>
    `);
    w.document.close();
    printWhenReady(w);
  };

  // Exercise operations
  const openCreateExercise = () => {
    setExerciseForm({ ...emptyExercise, lesson: selectedLesson._id, questions: [{ ...emptyQ, options: ['', '', '', ''] }] });
    setEditExerciseId(null);
    setExerciseModal(true);
  };

  const openEditExercise = (ex) => {
    setExerciseForm(ex);
    setEditExerciseId(ex._id);
    setExerciseModal(true);
  };

  const handleExerciseSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (editExerciseId) {
        await api.put(`/exercises/${editExerciseId}`, exerciseForm);
        toast.success('Cập nhật bài tập thành công');
      } else {
        await api.post('/exercises', { ...exerciseForm, lesson: selectedLesson._id });
        toast.success('Tạo bài tập thành công');
      }
      setExerciseModal(false);
      api.get(`/exercises?lesson=${selectedLesson._id}`).then(res => setExercises(res.data));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteExercise = async (id) => {
    if (!confirm('Xóa bài tập này?')) return;
    try {
      await api.delete(`/exercises/${id}`);
      toast.success('Xóa thành công');
      api.get(`/exercises?lesson=${selectedLesson._id}`).then(res => setExercises(res.data));
    } catch {
      toast.error('Xóa thất bại');
    }
  };

  const visibleLessons = lessons.filter(l => String(l.title || '').toLowerCase().includes(searchLesson.toLowerCase()));
  const canReorderLessons = selectedCourse && !searchLesson.trim();
  const sortedCourses = useMemo(() => {
    const levelById = new Map(classLevels.map(level => [level._id, level]));
    return courses.map(course => {
      const level = levelById.get(course.level?._id || course.level) || course.level;
      const titleGrade = course.title?.match(/\b(?:lớp|lop|khối|khoi|toán|toan)\s*(\d{1,2})\b/i)?.[1];
      return { course, level, grade: gradeNumber(level) ?? gradeNumber({ name: titleGrade }) };
    }).sort((a, b) => (a.grade ?? 13) - (b.grade ?? 13));
  }, [courses, classLevels]);
  const totalCoursePages = Math.max(1, Math.ceil(courses.length / COURSES_PER_PAGE));
  const safeCoursePage = Math.min(coursePage, totalCoursePages);
  const coursePageStart = (safeCoursePage - 1) * COURSES_PER_PAGE;
  const coursePageEnd = Math.min(coursePageStart + COURSES_PER_PAGE, courses.length);
  const courseGroups = new Map();
  for (const item of sortedCourses.slice(coursePageStart, coursePageEnd)) {
    if (!courseGroups.has(item.grade)) courseGroups.set(item.grade, []);
    courseGroups.get(item.grade).push(item);
  }
  const totalLessonPages = Math.max(1, Math.ceil(visibleLessons.length / LESSONS_PER_PAGE));
  const safeLessonPage = Math.min(lessonPage, totalLessonPages);
  const lessonPageStart = (safeLessonPage - 1) * LESSONS_PER_PAGE;
  const lessonPageEnd = Math.min(lessonPageStart + LESSONS_PER_PAGE, visibleLessons.length);
  const paginatedLessons = visibleLessons.slice(lessonPageStart, lessonPageEnd);
  const curriculumGrades = Object.keys(curriculum || {}).sort((a, b) => Number(a) - Number(b));
  const autoLessonTopics = Object.values((curriculum || {})[autoLessonGrade] || {})
    .flatMap(topics => Array.isArray(topics) ? topics : [])
    .map(topic => String(topic || '').trim())
    .filter(Boolean);

  const handleAutoCreateLessonFromTopic = async () => {
    if (!selectedCourse?._id) return;
    const title = autoLessonTopic.trim();
    if (!title) return toast.error('Chọn chủ đề trước');

    const exists = lessons.some(lesson => String(lesson.title || '').trim().toLowerCase() === title.toLowerCase());
    if (exists) return toast.error('Chủ đề này đã có bài học trong khóa học');

    const nextOrder = lessons.reduce((maxOrder, lesson) => Math.max(maxOrder, Number(lesson.order) || 0), 0) + 1;
    setAutoCreatingLesson(true);
    try {
      await api.post('/lessons', {
        title,
        course: selectedCourse._id,
        order: nextOrder,
        duration: '',
        content: '',
        videoUrl: '',
        isPublished: false,
      });
      const { data } = await api.get(`/lessons?course=${selectedCourse._id}`);
      setLessons(data || []);
      setAutoLessonTopic('');
      toast.success('Đã tạo bài học tự động');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không tạo được bài học tự động');
    } finally {
      setAutoCreatingLesson(false);
    }
  };

  const handleLessonDrop = async (targetLessonId) => {
    if (!canReorderLessons || !dragLessonId || dragLessonId === targetLessonId) {
      setDragLessonId(null);
      return;
    }

    const fromIndex = lessons.findIndex((lesson) => lesson._id === dragLessonId);
    const toIndex = lessons.findIndex((lesson) => lesson._id === targetLessonId);
    if (fromIndex < 0 || toIndex < 0) {
      setDragLessonId(null);
      return;
    }

    const previous = lessons;
    const reordered = [...lessons];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    const optimistic = reordered.map((lesson, index) => ({ ...lesson, order: index + 1 }));
    setLessons(optimistic);
    setSelectedLesson(prev => prev ? optimistic.find(lesson => lesson._id === prev._id) || prev : prev);
    setDragLessonId(null);

    try {
      const { data } = await api.patch('/lessons/reorder', {
        course: selectedCourse._id,
        lessonIds: optimistic.map((lesson) => lesson._id),
      });
      setLessons(data || optimistic);
      toast.success('Đã cập nhật thứ tự bài học');
    } catch (err) {
      setLessons(previous);
      toast.error(err.response?.data?.message || 'Không lưu được thứ tự bài học');
    }
  };

  return (
    <div className="w-full flex-1 min-h-0 bg-gray-50 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-3 shrink-0">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <h1 className="text-lg font-bold text-gray-900">Quản lý nội dung</h1>
            <p className="text-gray-500 text-sm break-words min-w-0">
              {selectedCourse ? selectedCourse.title : `${courses.length} khóa học`}
            </p>
          </div>
          {!selectedCourse && (
            <button
              onClick={openCreateCourse}
              className="btn-primary flex items-center gap-2"
            >
              <FiPlus size={18} /> Thêm khóa học
            </button>
          )}
          {selectedCourse && <button type="button" onClick={() => setSearchParams({})} className="btn-secondary flex items-center gap-2 text-sm py-2"><FiArrowLeft size={16} /> Khóa học</button>}
        </div>
      </div>

      {/* Content - List view */}
      {!selectedCourse && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">
          <div className="w-full">
            {courses.length === 0 ? (
              <div className="card p-12 text-center text-gray-500">
                <FiBook size={48} className="mx-auto mb-4 text-gray-300" />
                <p className="text-lg">Chưa có khóa học nào</p>
                <p className="text-sm mt-2">Hãy tạo khóa học đầu tiên của bạn</p>
              </div>
            ) : (
              <div className="space-y-6">
                {[...courseGroups].map(([grade, items]) => (
                  <section key={grade ?? 'unassigned'} aria-labelledby={`course-grade-${grade ?? 'unassigned'}`}
                    className={`overflow-hidden rounded-xl border bg-white shadow-sm ${grade ? 'border-blue-200' : 'border-slate-300'}`}>
                    <header className={`flex items-center gap-3 border-b border-l-4 px-4 py-3 sm:px-5 ${grade ? 'border-b-blue-200 border-l-blue-600 bg-blue-50 text-blue-950' : 'border-b-slate-300 border-l-slate-500 bg-slate-100 text-slate-800'}`}>
                      <FiLayers aria-hidden="true" className="shrink-0 text-lg" />
                      <h2 id={`course-grade-${grade ?? 'unassigned'}`} className="text-base font-bold sm:text-lg">
                        {grade ? `Khối ${grade}` : 'Chưa xác định khối'}
                      </h2>
                    </header>
                    <div className="divide-y divide-gray-200">
                      {items.map(({ course, level }) => (
                        <div
                          key={course._id}
                          className="cursor-pointer px-4 py-4 transition-colors hover:bg-blue-50/50 focus-within:bg-blue-50/50 sm:px-5"
                          onClick={() => setSearchParams({ course: course._id })}
                        >
                          <div className="flex flex-col sm:flex-row justify-between items-start gap-3">
                            <div className="flex-1 min-w-0">
                              <h3 className="text-base font-bold text-gray-900 break-words">{course.title}</h3>
                              <p className="text-gray-600 text-sm mt-1 line-clamp-2">{course.description}</p>
                              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-gray-500">
                                {level?.name && (
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full font-medium ${level.bgColor} ${level.textColor}`}>{level.name}</span>
                                )}
                                <span>⏱️ {course.duration || '—'}</span>
                                <span>{course.isPublished ? '✅ Đã công khai' : '🔒 Nháp'}</span>
                              </div>
                            </div>
                            <div className="flex gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                              <button
                                onClick={() => setSearchParams({ course: course._id })}
                                className="text-blue-600 hover:text-blue-800 p-2 hover:bg-blue-50 rounded-lg transition-colors"
                                title="Xem chi tiết"
                              >
                                <FiEye size={18} />
                              </button>
                              <button
                                onClick={() => openCourseAsStudent(course._id)}
                                className="text-emerald-600 hover:text-emerald-800 p-2 hover:bg-emerald-50 rounded-lg transition-colors"
                                title="Xem như học sinh"
                              >
                                <FiExternalLink size={18} />
                              </button>
                              <button
                                onClick={() => handleEditCourse(course)}
                                className="text-green-600 hover:text-green-800 p-2 hover:bg-green-50 rounded-lg transition-colors"
                                title="Sửa khóa học"
                              >
                                <FiEdit2 size={18} />
                              </button>
                              <button
                                onClick={() => handleDeleteCourse(course._id)}
                                className="text-red-500 hover:text-red-700 p-2 hover:bg-red-50 rounded-lg transition-colors"
                                title="Xóa khóa học"
                              >
                                <FiTrash2 size={18} />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
                {courses.length > COURSES_PER_PAGE && (
                  <div className="flex items-center justify-between rounded-lg bg-white px-4 py-3 shadow-sm">
                    <span className="text-sm text-gray-500">
                      {coursePageStart + 1}-{coursePageEnd} / {courses.length} khóa học
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCoursePage(p => Math.max(1, p - 1))}
                        disabled={safeCoursePage === 1}
                        className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                      >
                        Trước
                      </button>
                      <span className="text-sm text-gray-500">Trang {safeCoursePage} / {totalCoursePages}</span>
                      <button
                        type="button"
                        onClick={() => setCoursePage(p => Math.min(totalCoursePages, p + 1))}
                        disabled={safeCoursePage === totalCoursePages}
                        className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                      >
                        Sau
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Content - Course detail with lessons */}
      {selectedCourse && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          <div className="shrink-0 space-y-3 border-b bg-white p-3 sm:px-4">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={openCreateLesson} className="btn-primary flex items-center gap-2">
                <FiPlus size={16} /> Thêm bài học
              </button>
              <button type="button" onClick={() => setExamPickerCourse(selectedCourseId)} disabled={courseExams.courseId !== selectedCourseId || courseExams.loading || courseExams.error} className="btn-secondary flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50">
                <FiPlus size={16} /> Thêm đề
              </button>
              <button type="button" onClick={() => openCourseAsStudent(selectedCourseId)} className="btn-secondary flex items-center gap-2">
                <FiExternalLink size={16} /> Xem khóa học như học sinh
              </button>
            </div>
            <nav aria-label="Nội dung khóa học" className="flex flex-wrap gap-2">
              {[['lessons', `Bài học (${lessons.length})`], ['exams', `Đề (${exams.length})`]].map(([tab, label]) => (
                <Link key={tab} to={`?course=${selectedCourseId}&tab=${tab}`} aria-current={activeTab === tab ? 'page' : undefined}
                  className={`rounded-lg px-3 py-2 text-sm font-medium ${activeTab === tab ? 'bg-blue-100 text-blue-800' : 'text-gray-600 hover:bg-gray-100'}`}>
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          {activeTab === 'exams' ? (
            <div className="flex-1 overflow-y-auto p-3 sm:p-4">
              <AdminCourseExamList courseId={selectedCourseId} exams={exams} loading={courseExams.loading} error={courseExams.error}
                openedExam={openedCourseExamId} onOpen={setOpenedCourseExamId} onRemoved={handleExamRemoved} onVisibilityChanged={handleExamVisibilityChanged}
                moving={movingCourseExam} onMove={handleMoveExam} />
            </div>
          ) : <>
          {/* Header when course selected */}
          <div className="bg-white border-b border-gray-200 px-3 py-3 sm:px-4 shrink-0">
            <div className="w-full">
              {/* Search and actions */}
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder="Tìm kiếm bài học..."
                  className="input-field flex-1 min-w-[180px]"
                  value={searchLesson}
                  onChange={e => {
                    setSearchLesson(e.target.value);
                    setLessonPage(1);
                  }}
                />
                <select
                  className="input-field w-28"
                  value={autoLessonGrade}
                  onChange={e => {
                    setAutoLessonGrade(e.target.value);
                    setAutoLessonTopic('');
                  }}
                >
                  {curriculumGrades.map(grade => <option key={grade} value={grade}>Lớp {grade}</option>)}
                </select>
                <select
                  className="input-field w-full sm:w-56"
                  value={autoLessonTopic}
                  onChange={e => setAutoLessonTopic(e.target.value)}
                >
                  <option value="">Chọn chủ đề</option>
                  {autoLessonTopics.map((topic, index) => <option key={`${topic}-${index}`} value={topic}>{topic}</option>)}
                </select>
                <button
                  type="button"
                  onClick={handleAutoCreateLessonFromTopic}
                  disabled={autoCreatingLesson || !autoLessonTopic}
                  className="btn-secondary flex items-center gap-2 disabled:opacity-50"
                >
                  <FiZap size={16} /> {autoCreatingLesson ? 'Đang tạo...' : 'Tạo tự động'}
                </button>
              </div>
            </div>
          </div>

          {/* Lessons list */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">
            <div className="w-full">
              {visibleLessons.length === 0 ? (
                <div className="card p-12 text-center text-gray-500">
                  <FiFileText size={48} className="mx-auto mb-4 text-gray-300" />
                  <p className="text-lg">Chưa có bài học nào</p>
                  <p className="text-sm mt-2">Hãy thêm bài học đầu tiên</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {paginatedLessons.map((lesson, idx) => (
                    <div
                      key={lesson._id}
                      draggable={canReorderLessons}
                      onDragStart={(e) => {
                        if (!canReorderLessons) return;
                        e.dataTransfer.effectAllowed = 'move';
                        setDragLessonId(lesson._id);
                      }}
                      onDragOver={(e) => {
                        if (canReorderLessons && dragLessonId) e.preventDefault();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleLessonDrop(lesson._id);
                      }}
                      onDragEnd={() => setDragLessonId(null)}
                      className={`card p-4 hover:shadow-md transition-shadow flex justify-between items-center group cursor-pointer ${
                        dragLessonId === lesson._id ? 'opacity-50 ring-2 ring-blue-300' : ''
                      }`}
                      onClick={() => setSelectedLesson(lesson)}
                    >
                      <span
                        className={`mr-3 p-2 rounded-lg ${canReorderLessons ? 'cursor-grab text-gray-400 group-hover:text-gray-600' : 'text-gray-200'}`}
                        title={canReorderLessons ? 'Kéo để sắp xếp thứ tự' : 'Xóa tìm kiếm để sắp xếp'}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <FiMenu size={18} />
                      </span>
                      <div className="flex-1">
                        <p className="font-semibold text-gray-900">{lessonPageStart + idx + 1}. {lesson.title}</p>
                        <div className="flex gap-4 mt-2 text-xs text-gray-500">
                          <span>⏱️ {lesson.duration || '—'} phút</span>
                          <span>{lesson.isPublished ? '✅ Đã đăng' : '🔒 Nháp'}</span>
                          <span>📋 {lesson.order} thứ tự</span>
                        </div>
                      </div>
                      <div className="flex gap-2 items-center">
                        <button
                          onClick={e => handleToggleLesson(e, lesson._id)}
                          title={lesson.isPublished ? 'Đang bật – Nhấn để tắt' : 'Đang tắt – Nhấn để bật'}
                          className={`p-2 rounded-lg text-xl ${lesson.isPublished ? 'text-green-500 hover:text-green-700 hover:bg-green-50' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'}`}
                        >
                          {lesson.isPublished ? <FiToggleRight size={20} /> : <FiToggleLeft size={20} />}
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); openEditLesson(lesson); }}
                          className="text-blue-600 hover:text-blue-800 p-2 hover:bg-blue-50 rounded-lg"
                          title="Sửa"
                        >
                          <FiEdit2 size={18} />
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); handleDeleteLesson(lesson._id); }}
                          className="text-red-500 hover:text-red-700 p-2 hover:bg-red-50 rounded-lg"
                          title="Xóa"
                        >
                          <FiTrash2 size={18} />
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); setSelectedLesson(lesson); }}
                          className="text-gray-600 hover:text-gray-800 p-2 hover:bg-gray-50 rounded-lg"
                          title="Xem chi tiết"
                        >
                          <FiChevronRight size={18} />
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); openLessonAsStudent(lesson._id); }}
                          className="text-emerald-600 hover:text-emerald-800 p-2 hover:bg-emerald-50 rounded-lg"
                          title="Xem như học sinh"
                        >
                          <FiExternalLink size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {visibleLessons.length > LESSONS_PER_PAGE && (
                    <div className="mt-4 flex items-center justify-between rounded-lg bg-white px-4 py-3 shadow-sm">
                      <span className="text-sm text-gray-500">
                        {lessonPageStart + 1}-{lessonPageEnd} / {visibleLessons.length} bài học
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setLessonPage(p => Math.max(1, p - 1))}
                          disabled={safeLessonPage === 1}
                          className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                        >
                          Trước
                        </button>
                        <span className="text-sm text-gray-500">Trang {safeLessonPage} / {totalLessonPages}</span>
                        <button
                          type="button"
                          onClick={() => setLessonPage(p => Math.min(totalLessonPages, p + 1))}
                          disabled={safeLessonPage === totalLessonPages}
                          className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                        >
                          Sau
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          </>}
          {examPickerCourse === selectedCourseId && <CourseExamPicker courseId={selectedCourseId} addedExams={exams}
            onAdded={handleExamsAdded} onClose={() => setExamPickerCourse(null)} />}
          {/* Lesson detail modal */}
          {selectedLesson && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-center p-6 border-b sticky top-0 bg-white">
                  <h2 className="font-bold text-lg">{selectedLesson.title}</h2>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handlePrintLesson}
                      className="flex items-center gap-1 text-xs bg-blue-600 text-white px-3 py-1.5 rounded hover:bg-blue-700"
                    >
                      <FiPrinter size={14} /> In bài
                    </button>
                    <button
                      onClick={() => openLessonAsStudent(selectedLesson._id)}
                      className="flex items-center gap-1 text-xs bg-emerald-600 text-white px-3 py-1.5 rounded hover:bg-emerald-700"
                    >
                      <FiExternalLink size={14} /> Xem như học sinh
                    </button>
                    <button onClick={() => { setSelectedLesson(null); setExercises([]); }}>
                      <FiX size={24} />
                    </button>
                  </div>
                </div>

                <div className="p-6">
                  <div className="grid grid-cols-2 gap-4 mb-6">
                    <div>
                      <label className="block text-sm font-medium text-gray-700">Thứ tự</label>
                      <p className="text-gray-900 font-semibold">{selectedLesson.order}</p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700">Thời lượng</label>
                      <p className="text-gray-900 font-semibold">{selectedLesson.duration || '—'} phút</p>
                    </div>
                  </div>

                  {selectedLesson.videoUrl && (
                    <div className="mb-6 rounded-lg overflow-hidden bg-black aspect-video">
                      <iframe
                        src={toEmbedUrl(selectedLesson.videoUrl)}
                        className="w-full h-full"
                        allowFullScreen
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      ></iframe>
                    </div>
                  )}

                  {selectedLesson.content && (
                    <div className="admin-lesson-content mb-6">
                      <div
                        className="ql-editor"
                        dangerouslySetInnerHTML={{ __html: selectedLesson.content }}
                      />
                    </div>
                  )}

                  {/* Exercises section */}
                  <div className="mt-6 pt-6 border-t">
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                        <FiLayers size={18} /> Bài tập ({exercises.length})
                      </h3>
                      <button onClick={openCreateExercise} className="btn-primary text-xs flex items-center gap-1">
                        <FiPlus size={12} /> Thêm bài tập
                      </button>
                    </div>

                    {exercises.length === 0 ? (
                      <div className="p-6 text-center text-gray-500">
                        <FiLayers size={32} className="mx-auto mb-2 text-gray-300" />
                        <p>Chưa có bài tập nào</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {exercises.map((ex) => (
                          <div key={ex._id} className="border border-gray-200 rounded-lg p-4">
                            <div className="flex justify-between items-start">
                              <div>
                                <p className="font-semibold text-gray-900">{ex.title}</p>
                                <p className="text-xs text-gray-500 mt-1">
                                  {ex.questions?.length || 0} câu • {ex.timeLimit} phút • Đạt {ex.passingScore}%
                                </p>
                              </div>
                              <div className="flex gap-1">
                                <button onClick={() => openEditExercise(ex)} className="text-blue-600 p-1">
                                  <FiEdit2 size={16} />
                                </button>
                                <button onClick={() => handleDeleteExercise(ex._id)} className="text-red-500 p-1">
                                  <FiTrash2 size={16} />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Course Modal */}
      {courseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center p-6 border-b sticky top-0 bg-white">
              <h2 className="font-bold text-lg">{editingCourseId ? 'Sửa khóa học' : 'Tạo khóa học mới'}</h2>
              <button onClick={() => { setCourseModal(false); setEditingCourseId(null); }}><FiX /></button>
            </div>
            <form onSubmit={handleCourseSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tiêu đề *</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Nhập tiêu đề khóa học"
                  value={courseForm.title}
                  onChange={e => setCourseForm({ ...courseForm, title: e.target.value })}
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mô tả *</label>
                <textarea
                  className="input-field resize-none"
                  rows={3}
                  placeholder="Nhập mô tả khóa học"
                  value={courseForm.description}
                  onChange={e => setCourseForm({ ...courseForm, description: e.target.value })}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Cấp độ lớp</label>
                  <select
                    className="input-field"
                    value={courseForm.level}
                    onChange={e => setCourseForm({ ...courseForm, level: e.target.value })}
                  >
                    <option value="">-- Chọn cấp độ --</option>
                    {classLevels.map(l => <option key={l._id} value={l._id}>{l.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Thời lượng (giờ)</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Ví dụ: 10 giờ"
                    value={courseForm.duration}
                    onChange={e => setCourseForm({ ...courseForm, duration: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">URL Hình thumbnail</label>
                <input
                  type="url"
                  className="input-field"
                  placeholder="https://example.com/image.jpg"
                  value={courseForm.thumbnail}
                  onChange={e => setCourseForm({ ...courseForm, thumbnail: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tags (phân cách bằng dấu phẩy)</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Ví dụ: tag1, tag2, tag3"
                  value={courseForm.tags.join(', ')}
                  onChange={e => setCourseForm({ ...courseForm, tags: e.target.value.split(',').map(t => t.trim()).filter(t => t) })}
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => { setCourseModal(false); setEditingCourseId(null); }} className="btn-secondary flex-1">Hủy</button>
                <button type="submit" disabled={loading} className="btn-primary flex-1">
                  {loading ? 'Đang lưu...' : editingCourseId ? 'Lưu thập chỉ' : 'Tạo khóa học'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lesson Modal */}

      {/* Exercise Modal */}
      {exerciseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center p-6 border-b sticky top-0 bg-white">
              <h2 className="font-bold text-lg">{editExerciseId ? 'Chỉnh sửa' : 'Tạo'} bài tập</h2>
              <button onClick={() => setExerciseModal(false)}><FiX /></button>
            </div>
            <form onSubmit={handleExerciseSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tiêu đề *</label>
                <input
                  className="input-field"
                  value={exerciseForm.title}
                  onChange={e => setExerciseForm({ ...exerciseForm, title: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mô tả</label>
                <textarea
                  className="input-field resize-none"
                  rows={3}
                  value={exerciseForm.description}
                  onChange={e => setExerciseForm({ ...exerciseForm, description: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Thời gian (phút)</label>
                  <input
                    type="number"
                    className="input-field"
                    value={exerciseForm.timeLimit}
                    onChange={e => setExerciseForm({ ...exerciseForm, timeLimit: Number(e.target.value) })}
                    min={1}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Điểm đạt (%)</label>
                  <input
                    type="number"
                    className="input-field"
                    value={exerciseForm.passingScore}
                    onChange={e => setExerciseForm({ ...exerciseForm, passingScore: Number(e.target.value) })}
                    min={0}
                    max={100}
                  />
                </div>
              </div>

              {/* Questions */}
              <div>
                <div className="flex justify-between items-center mb-3">
                  <label className="text-sm font-medium text-gray-700">Câu hỏi ({exerciseForm.questions?.length})</label>
                  <button
                    type="button"
                    onClick={() =>
                      setExerciseForm(f => ({
                        ...f,
                        questions: [...f.questions, { ...emptyQ, options: ['', '', '', ''] }],
                      }))
                    }
                    className="text-blue-600 text-sm hover:underline"
                  >
                    + Thêm câu hỏi
                  </button>
                </div>
                {exerciseForm.questions?.map((q, qi) => (
                  <div key={qi} className="border border-gray-200 rounded-lg p-4 mb-3">
                    <div className="flex justify-between mb-2">
                      <span className="text-sm font-medium text-gray-700">Câu {qi + 1}</span>
                      <button
                        type="button"
                        onClick={() => setExerciseForm(f => ({ ...f, questions: f.questions.filter((_, i) => i !== qi) }))}
                        className="text-red-500 text-xs"
                      >
                        <FiX />
                      </button>
                    </div>
                    <input
                      className="input-field mb-2 text-sm"
                      placeholder="Nội dung câu hỏi"
                      value={q.question}
                      onChange={e =>
                        setExerciseForm(f => ({
                          ...f,
                          questions: f.questions.map((qq, i) => (i === qi ? { ...qq, question: e.target.value } : qq)),
                        }))
                      }
                    />
                    {q.options.map((opt, oi) => (
                      <div key={oi} className="flex items-center gap-2 mb-1">
                        <input
                          type="radio"
                          name={`correct_${qi}`}
                          checked={q.correctAnswer === oi}
                          onChange={() =>
                            setExerciseForm(f => ({
                              ...f,
                              questions: f.questions.map((qq, i) => (i === qi ? { ...qq, correctAnswer: oi } : qq)),
                            }))
                          }
                        />
                        <input
                          className="input-field flex-1 text-sm py-1.5"
                          placeholder={`Đáp án ${String.fromCharCode(65 + oi)}`}
                          value={opt}
                          onChange={e =>
                            setExerciseForm(f => ({
                              ...f,
                              questions: f.questions.map((qq, i) =>
                                i === qi ? { ...qq, options: qq.options.map((o, j) => (j === oi ? e.target.value : o)) } : qq
                              ),
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exerciseForm.isPublished}
                  onChange={e => setExerciseForm({ ...exerciseForm, isPublished: e.target.checked })}
                />
                <span className="text-sm font-medium text-gray-700">Công khai</span>
              </label>

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setExerciseModal(false)} className="btn-secondary flex-1">Hủy</button>
                <button type="submit" disabled={loading} className="btn-primary flex-1">
                  {loading ? 'Đang lưu...' : 'Lưu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function toEmbedUrl(url) {
  if (!url) return '';
  if (url.includes('youtube.com/embed/') || url.includes('player.vimeo.com')) return url;
  const watchMatch = url.match(/[?&]v=([^&]+)/);
  if (watchMatch) return `https://www.youtube.com/embed/${watchMatch[1]}`;
  const shortMatch = url.match(/youtu\.be\/([^?]+)/);
  if (shortMatch) return `https://www.youtube.com/embed/${shortMatch[1]}`;
  return url;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function printWhenReady(printWindow) {
  const doc = printWindow.document;
  const waitForLoad = doc.readyState === 'complete'
    ? Promise.resolve()
    : new Promise(resolve => {
        printWindow.addEventListener('load', resolve, { once: true });
        setTimeout(resolve, 1200);
      });
  const waitForFonts = doc.fonts?.ready?.catch?.(() => {}) || Promise.resolve();
  const waitForImages = Promise.all(
    Array.from(doc.images).map(img => (
      img.complete
        ? Promise.resolve()
        : new Promise(resolve => {
            img.onload = resolve;
            img.onerror = resolve;
          })
    ))
  );

  await waitForLoad;
  await waitForFonts;
  await waitForImages;
  await new Promise(resolve => setTimeout(resolve, 150));

  printWindow.focus();
  printWindow.print();
}

function renderLessonContentHtml(content) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = content;

  wrapper.querySelectorAll('.ql-formula').forEach(span => {
    const formula = span.getAttribute('data-value') || span.textContent;
    if (!formula) return;
    try {
      span.outerHTML = katex.renderToString(formula.trim(), { throwOnError: false });
    } catch {}
  });

  const walker = document.createTreeWalker(
    wrapper,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        let el = node.parentElement;
        while (el && el !== wrapper) {
          if (
            el.classList.contains('ql-formula') ||
            el.classList.contains('katex') ||
            el.classList.contains('katex-display') ||
            ['CODE', 'PRE'].includes(el.tagName)
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          el = el.parentElement;
        }
        return /\$|\\\(|\\\[/.test(node.textContent) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    }
  );

  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) textNodes.push(node);

  textNodes.forEach(textNode => {
    const html = renderLatexInText(textNode.textContent);
    if (html === textNode.textContent) return;
    const span = document.createElement('span');
    span.innerHTML = html;
    textNode.parentNode.replaceChild(span, textNode);
  });

  return wrapper.innerHTML;
}

function renderLatexInText(text) {
  return text
    .replace(/\\\[([\s\S]+?)\\\]/g, (match, formula) => renderFormula(formula, true, match))
    .replace(/\$\$([\s\S]+?)\$\$/g, (match, formula) => renderFormula(formula, true, match))
    .replace(/\\\(([\s\S]+?)\\\)/g, (match, formula) => renderFormula(formula, false, match))
    .replace(/\$([^$\n]+?)\$/g, (match, formula) => renderFormula(formula, false, match));
}

function renderFormula(formula, displayMode, fallback) {
  if (!formula.trim()) return fallback;
  try {
    return katex.renderToString(formula.trim(), { displayMode, throwOnError: false });
  } catch {
    return fallback;
  }
}

/* ───── Quill content styles for admin lesson preview ───── */
const lessonContentStyle = `
  .admin-lesson-content .ql-editor { padding: 0; border: none; font-family: inherit; font-size: 1rem; line-height: 1.7; }
  .admin-lesson-content .ql-editor h1 { font-size: 1.75em; font-weight: bold; margin: 1em 0 0.5em; }
  .admin-lesson-content .ql-editor h2 { font-size: 1.4em; font-weight: bold; margin: 0.75em 0 0.4em; }
  .admin-lesson-content .ql-editor h3 { font-size: 1.2em; font-weight: bold; margin: 0.6em 0 0.3em; }
  .admin-lesson-content .ql-editor p { margin: 0.8em 0; }
  .admin-lesson-content .ql-editor ul { margin: 1em 0; padding-left: 2em; list-style-type: disc; }
  .admin-lesson-content .ql-editor ol { margin: 1em 0; padding-left: 2em; list-style-type: decimal; }
  .admin-lesson-content .ql-editor li { margin: 0.4em 0; }
  .admin-lesson-content .ql-editor blockquote { border-left: 4px solid #3b82f6; margin: 1em 0; padding: 0.5em 1em; background: #f0f9ff; color: #1e40af; }
  .admin-lesson-content .ql-editor code { background: #f3f4f6; padding: 2px 6px; border-radius: 3px; font-family: 'Courier New', monospace; font-size: 0.9em; }
  .admin-lesson-content .ql-editor pre { background: #1f2937; color: #f3f4f6; padding: 1em; border-radius: 4px; overflow-x: auto; margin: 1em 0; }
  .admin-lesson-content .ql-editor pre code { background: none; padding: 0; color: inherit; }
  .admin-lesson-content .ql-editor strong { font-weight: bold; }
  .admin-lesson-content .ql-editor em { font-style: italic; }
  .admin-lesson-content .ql-editor img { max-width: 100%; height: auto; margin: 1em 0; border-radius: 4px; }
  .admin-lesson-content .ql-editor table { border-collapse: collapse; width: 100%; margin: 1em 0; }
  .admin-lesson-content .ql-editor table td, .admin-lesson-content .ql-editor table th { border: 1px solid #d1d5db; padding: 8px 12px; }
  .admin-lesson-content .ql-editor table th { background: #f3f4f6; font-weight: bold; }
  .admin-lesson-content .katex-display { display: flex; justify-content: center; margin: 1.5em 0; overflow-x: auto; }
`;

// Inject styles once
if (typeof document !== 'undefined' && !document.getElementById('admin-lesson-style')) {
  const style = document.createElement('style');
  style.id = 'admin-lesson-style';
  style.textContent = lessonContentStyle;
  document.head.appendChild(style);
}
