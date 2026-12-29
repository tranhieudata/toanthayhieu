import { useEffect, useMemo, useState, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { FiBook, FiClock, FiPlus, FiRepeat, FiEdit2, FiTrash2, FiX, FiChevronRight, FiPrinter, FiSearch, FiZap, FiExternalLink } from 'react-icons/fi';
import VN_MATH_CURRICULUM from '../../utils/vnMathCurriculum';
import { openAuthenticatedPage } from '../../utils/authSession';
import { gradeNumber } from '../../utils/classGrade';
import { LESSON_SECTIONS, lessonSectionKey } from '../../utils/lessonSections';
import LessonBoard from '../../components/LessonBoard';
import GradeCover from '../../components/GradeCover';
import useEscape from '../../hooks/useEscape';
import AdminExamEditor from './AdminExamEditor';
import LessonAssignments from '../../components/LessonAssignments';
import AdminCourseExamList from '../../components/AdminCourseExamList';
import CourseExamPicker from '../../components/CourseExamPicker';
import 'katex/dist/katex.min.css';
import katex from 'katex';

const emptyExercise = { title: '', description: '', lesson: '', timeLimit: 30, passingScore: 70, isPublished: false, questions: [] };
const emptyQ = { question: '', options: ['', '', '', ''], correctAnswer: 0, explanation: '' };
const emptyCourse = { title: '', description: '', level: '', thumbnail: '', duration: '', tags: [] };

export default function AdminContentManager() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [courses, setCourses] = useState([]);
  const selectedCourseId = searchParams.get('course');
  const selectedCourse = courses.find(course => course._id === selectedCourseId);
  const [courseExams, setCourseExams] = useState({ courseId: null, items: [], loading: false, error: false });
  const [examPickerCourse, setExamPickerCourse] = useState(null);
  const [movingCourseExam, setMovingCourseExam] = useState(false);
  const exams = courseExams.courseId === selectedCourseId ? courseExams.items : [];
  const [lessons, setLessons] = useState([]);
  const [assignmentVersion, setAssignmentVersion] = useState(0);
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedTab === 'exams' || requestedTab !== 'lessons' && exams.length > 0 && lessons.length === 0 ? 'exams' : 'lessons';
  const [selectedLesson, setSelectedLesson] = useState(null);
  const [creatingExam, setCreatingExam] = useState(false);
  const [searchLesson, setSearchLesson] = useState('');
  const [coursesStatus, setCoursesStatus] = useState('loading');
  const [lessonsStatus, setLessonsStatus] = useState('loading');
  const [lessonReload, setLessonReload] = useState(0);
  const [movingLessons, setMovingLessons] = useState(false);
  const [homework, setHomework] = useState([]);
  const [showAutoLesson, setShowAutoLesson] = useState(false);
  const [curriculum, setCurriculum] = useState(VN_MATH_CURRICULUM);
  const [autoLessonTopic, setAutoLessonTopic] = useState('');
  const [autoLessonSection, setAutoLessonSection] = useState('algebra');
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
    api.get('/courses/admin/all')
      .then(res => { setCourses(res.data); setCoursesStatus('ready'); })
      .catch(() => setCoursesStatus(status => status === 'ready' ? status : 'error'));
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

  // Bài tập của từng bài học, hiện ngay dưới tên bài
  useEffect(() => {
    if (!selectedCourseId) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    api.get('/teaching-sessions/homework-options', { params: { courses: selectedCourseId }, signal })
      .then(({ data }) => { if (!signal.aborted) setHomework([...data.exams.map(exam => ({ ...exam, isExam: true })), ...data.homeworks]); })
      .catch(() => { if (!signal.aborted) toast.error('Không tải được bài tập về nhà của các bài học', { id: 'lesson-homework' }); });
    return () => controller.abort();
  }, [selectedCourseId, assignmentVersion, lessonReload]);

  // Load courses
  useEffect(() => {
    loadCourses();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setLessons([]);
    setSelectedLesson(null);
    setCreatingExam(false);
    setSearchLesson('');
    setMovingLessons(false);
    setHomework([]);
    setAutoLessonTopic('');
    if (!selectedCourseId) return;

    const controller = new AbortController();
    const { signal } = controller;
    setLessonsStatus('loading');
    setCourseExams({ courseId: selectedCourseId, items: [], loading: true, error: false });
    api.get('/lessons', { params: { course: selectedCourseId }, signal })
      .then(({ data }) => { if (!signal.aborted) { setLessons(data); setLessonsStatus('ready'); } })
      .catch(() => { if (!signal.aborted) setLessonsStatus('error'); });
    api.get('/exams', { params: { courseId: selectedCourseId, summary: true }, signal })
      .then(({ data }) => {
        if (!signal.aborted) setCourseExams({ courseId: selectedCourseId, items: data, loading: false, error: false });
      })
      .catch(() => {
        if (!signal.aborted) setCourseExams({ courseId: selectedCourseId, items: [], loading: false, error: true });
      });
    return () => controller.abort();
  }, [selectedCourseId, lessonReload]);

  const handleExamsAdded = (added) => {
    setCourseExams(current => {
      if (current.courseId !== selectedCourseId) return current;
      const byId = new Map(current.items.map(exam => [exam._id, exam]));
      added.forEach(exam => byId.set(exam._id, exam));
      return { ...current, items: [...byId.values()], error: false };
    });
  };

  const handleExamRemoved = (examId, permanently) => {
    setCourseExams(current => permanently || current.courseId === selectedCourseId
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

  // Course operations
  const openCreateCourse = () => {
    const level = selectedGrade && classLevels.find(item => String(gradeNumber(item)) === selectedGrade.key);
    setCourseForm({ ...emptyCourse, level: level?._id || '' });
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
  const openCreateLesson = (section = 'algebra') => {
    navigate(`/admin/lessons/new?course=${selectedCourse._id}&section=${section}`);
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
      setLessons(current => current.filter(lesson => lesson._id !== id));
      setSelectedLesson(null);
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
  const openEditExercise = (ex) => {
    setExerciseForm(ex);
    setEditExerciseId(ex._id);
    setExerciseModal(true);
  };

  const handleExerciseSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.put('/exercises/' + editExerciseId, exerciseForm);
      toast.success('Cập nhật bài tập thành công');
      setExerciseModal(false);
      setAssignmentVersion(v => v + 1);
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
      setAssignmentVersion(v => v + 1);
    } catch {
      toast.error('Xóa thất bại');
    }
  };

  useEscape(Boolean(selectedLesson) && !creatingExam && !exerciseModal, () => setSelectedLesson(null));
  useEscape(movingLessons && !selectedLesson, () => setMovingLessons(false));
  useEscape(courseModal, () => { if (!loading) setCourseModal(false); });

  const sortedCourses = useMemo(() => {
    const levelById = new Map(classLevels.map(level => [level._id, level]));
    return courses.map(course => {
      const level = levelById.get(course.level?._id || course.level) || course.level;
      const titleGrade = course.title?.match(/\b(?:lớp|lop|khối|khoi|toán|toan)\s*(\d{1,2})\b/i)?.[1];
      return { course, level, grade: gradeNumber(level) ?? gradeNumber({ name: titleGrade }) };
    }).sort((a, b) => (a.grade ?? 13) - (b.grade ?? 13));
  }, [courses, classLevels]);
  const gradeCards = useMemo(() => {
    const cards = new Map();
    const addCard = grade => {
      const key = grade ? String(grade) : 'other';
      if (!cards.has(key)) cards.set(key, { key, grade, label: grade ? `Khối ${grade}` : 'Chưa xác định khối', items: [], cover: '' });
      return cards.get(key);
    };
    classLevels.filter(level => level.isActive !== false).map(gradeNumber).filter(Boolean).forEach(addCard);
    sortedCourses.forEach(item => {
      const card = addCard(item.grade);
      card.items.push(item);
      card.cover ||= item.course.thumbnail || '';
    });
    return [...cards.values()].sort((a, b) => (a.grade ?? 13) - (b.grade ?? 13));
  }, [sortedCourses, classLevels]);
  const selectedGrade = gradeCards.find(card => card.key === searchParams.get('grade'));
  const courseGradeKey = gradeCards.find(card => card.items.some(item => item.course._id === selectedCourseId))?.key;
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
        section: autoLessonSection,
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

  // The move shows at once; a failed save puts the lessons back.
  const moveLessons = async (lessonIds, section, canUndo = true) => {
    if (!lessonIds.length) return;
    const previousSection = LESSON_SECTIONS.find(item => item.key !== section).key;
    const place = key => setLessons(current => current.map(lesson => lessonIds.includes(lesson._id) ? { ...lesson, section: key } : lesson));
    place(section);
    try {
      await api.patch('/lessons/section', { course: selectedCourse._id, lessonIds, section });
      toast.success(t => (
        <span className="flex items-center gap-3">
          Đã chuyển {lessonIds.length} bài sang {LESSON_SECTIONS.find(item => item.key === section).label}
          {canUndo && <button type="button" className="shrink-0 font-semibold text-blue-700 hover:underline" onClick={() => { toast.dismiss(t.id); moveLessons(lessonIds, previousSection, false); }}>Hoàn tác</button>}
        </span>
      ), { id: 'move-lessons', duration: 5000 });
    } catch (err) {
      place(previousSection);
      toast.error(err.response?.data?.message || 'Không chuyển được bài học');
    }
  };

  const handleLessonReorder = async (lessonId, targetLessonId) => {
    const fromIndex = lessons.findIndex(lesson => lesson._id === lessonId);
    const toIndex = lessons.findIndex(lesson => lesson._id === targetLessonId);
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
    const previousOrder = new Map(lessons.map(lesson => [lesson._id, lesson.order]));
    const reordered = [...lessons];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    setLessons(reordered.map((lesson, index) => ({ ...lesson, order: index + 1 })));
    try {
      await api.patch('/lessons/reorder', { course: selectedCourse._id, lessonIds: reordered.map(lesson => lesson._id) });
      toast.success('Đã cập nhật thứ tự bài học', { id: 'reorder-lessons' });
    } catch (err) {
      setLessons(current => current.map(lesson => ({ ...lesson, order: previousOrder.get(lesson._id) ?? lesson.order }))
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)));
      toast.error(err.response?.data?.message || 'Không lưu được thứ tự bài học');
    }
  };

  const gradeOfCourse = gradeCards.find(card => card.key === courseGradeKey);
  const crumbGrade = selectedCourse ? gradeOfCourse : selectedGrade;
  const crumbLink = 'rounded text-gray-500 hover:text-blue-700 hover:underline';

  return (
    <div className="w-full flex-1 min-h-0 bg-gray-50 flex flex-col">
      <header className="shrink-0 border-b border-gray-200 bg-white px-4 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
          <nav aria-label="Vị trí" className="min-w-0">
            <ol className="flex flex-wrap items-center gap-1.5 text-sm">
              <li>{crumbGrade || selectedCourse ? <Link to="/admin/content" className={crumbLink}>Quản lý nội dung</Link> : <h1 className="text-lg font-bold text-gray-900">Quản lý nội dung</h1>}</li>
              {crumbGrade && <li className="flex items-center gap-1.5"><FiChevronRight aria-hidden="true" size={14} className="text-gray-400" />
                {selectedCourse ? <Link to={`?grade=${crumbGrade.key}`} className={crumbLink}>{crumbGrade.label}</Link> : <h1 className="text-lg font-bold text-gray-900">{crumbGrade.label}</h1>}</li>}
              {selectedCourse && <li className="flex min-w-0 items-center gap-1.5"><FiChevronRight aria-hidden="true" size={14} className="shrink-0 text-gray-400" /><h1 className="break-words text-lg font-bold text-gray-900">{selectedCourse.title}</h1></li>}
            </ol>
          </nav>
          {selectedCourse ? <div className="flex flex-wrap items-center gap-2 text-sm">
            <button type="button" onClick={() => openCourseAsStudent(selectedCourseId)} title="Xem như học sinh" aria-label="Xem như học sinh" className="btn-secondary flex items-center gap-2"><FiExternalLink size={16} /> <span className="hidden sm:inline">Xem như học sinh</span></button>
            <button type="button" onClick={() => setExamPickerCourse(selectedCourseId)} disabled={courseExams.courseId !== selectedCourseId || courseExams.loading || courseExams.error} className="btn-secondary flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"><FiPlus size={16} /> Thêm đề</button>
            <button type="button" onClick={() => openCreateLesson()} className="btn-primary flex items-center gap-2"><FiPlus size={16} /> Thêm bài học</button>
          </div> : <button type="button" onClick={openCreateCourse} className="btn-primary flex items-center gap-2 text-sm"><FiPlus size={16} /> Thêm khóa học</button>}
        </div>
        {selectedCourse && <nav aria-label="Nội dung khóa học" className="-mb-px flex gap-5">
          {[['lessons', 'Bài học', lessons.length], ['exams', 'Đề', exams.length]].map(([tab, label, count]) => (
            <Link key={tab} to={`?course=${selectedCourseId}&tab=${tab}`} aria-current={activeTab === tab ? 'page' : undefined}
              className={`border-b-2 px-1 pb-2.5 text-sm font-semibold ${activeTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-900'}`}>
              {label} <span className="font-normal tabular-nums">{count}</span>
            </Link>
          ))}
        </nav>}
      </header>

      {!selectedCourse && (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {coursesStatus === 'loading' ? (
            <div role="status" aria-label="Đang tải khóa học" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {[0, 1, 2, 3].map(item => <div key={item} className="content-skeleton h-48" />)}
            </div>
          ) : coursesStatus === 'error' ? (
            <p role="alert" className="card p-8 text-center text-sm text-red-700">Không tải được danh sách khóa học. <button type="button" onClick={() => { setCoursesStatus('loading'); loadCourses(); }} className="font-medium underline">Thử lại</button></p>
          ) : !gradeCards.length ? (
            <div className="card p-12 text-center text-gray-500">
              <FiBook size={40} className="mx-auto mb-4 text-gray-400" />
              <p className="font-medium text-gray-900">Chưa có khóa học nào</p>
              <p className="mt-1 text-sm">Bấm Thêm khóa học để tạo khóa đầu tiên.</p>
            </div>
          ) : !selectedGrade ? (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {gradeCards.map(card => <li key={card.key}>
                <Link to={`?grade=${card.key}`} className="grade-card block overflow-hidden rounded-xl border border-gray-200 bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
                  <GradeCover grade={card.grade} image={card.cover} className="h-28" />
                  <span className="block px-4 py-3">
                    <span className="block text-base font-bold text-gray-900">{card.label}</span>
                    <span className="mt-0.5 block text-sm tabular-nums text-gray-500">{card.items.length} khóa học · {card.items.reduce((sum, { course }) => sum + Math.max(0, course.totalLessons || 0), 0)} bài học</span>
                  </span>
                </Link>
              </li>)}
            </ul>
          ) : !selectedGrade.items.length ? <p className="card p-10 text-center text-sm text-gray-500">{selectedGrade.label} chưa có khóa học.</p> : (
            <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
              {selectedGrade.items.map(({ course, grade }) => (
                <li key={course._id} className="group flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-gray-50">
                  <Link to={`?course=${course._id}`} className="flex min-w-[14rem] flex-1 items-center gap-4 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500">
                    <GradeCover grade={grade} image={course.thumbnail} className="is-small h-14 w-20 shrink-0 rounded-lg" />
                    <span className="min-w-0">
                      <span className="block break-words font-semibold text-gray-900 group-hover:text-blue-700">{course.title}</span>
                      <span className="mt-0.5 line-clamp-1 text-sm text-gray-500">{course.description}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                        <span className={`rounded px-1.5 py-0.5 font-medium ${course.isPublished ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{course.isPublished ? 'Công khai' : 'Nháp'}</span>
                        {course.duration && <span className="inline-flex items-center gap-1"><FiClock size={12} /> {course.duration}</span>}
                      </span>
                    </span>
                  </Link>
                  <div className="ml-auto flex shrink-0 text-gray-500">
                    <button type="button" onClick={() => openCourseAsStudent(course._id)} title="Xem như học sinh" aria-label={`Xem ${course.title} như học sinh`} className="rounded-lg p-2 hover:bg-gray-100"><FiExternalLink size={17} /></button>
                    <button type="button" onClick={() => handleEditCourse(course)} title="Sửa khóa học" aria-label={`Sửa ${course.title}`} className="rounded-lg p-2 hover:bg-gray-100"><FiEdit2 size={17} /></button>
                    <button type="button" onClick={() => handleDeleteCourse(course._id)} title="Xóa khóa học" aria-label={`Xóa ${course.title}`} className="rounded-lg p-2 hover:bg-gray-100 hover:text-red-700"><FiTrash2 size={17} /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Content - Course detail with lessons */}
      {selectedCourse && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {activeTab === 'exams' ? (
            <div className="flex-1 overflow-y-auto p-3 sm:p-4">
              <AdminCourseExamList key={selectedCourseId} courseId={selectedCourseId} exams={exams} loading={courseExams.loading} error={courseExams.error}
                onRemoved={handleExamRemoved} onVisibilityChanged={handleExamVisibilityChanged}
                moving={movingCourseExam} onMove={handleMoveExam} />
            </div>
          ) : <>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap gap-2">
              <label className="relative min-w-[14rem] flex-1">
                <FiSearch aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input type="search" aria-label="Tìm bài học" placeholder="Tìm bài học, không cần gõ dấu" className="input-field pl-9" value={searchLesson} onChange={e => setSearchLesson(e.target.value)} />
              </label>
              <button type="button" aria-pressed={movingLessons} disabled={lessonsStatus !== 'ready' || !lessons.length} onClick={() => setMovingLessons(value => !value)}
                title="Chuyển bài giữa Đại số và Hình học" aria-label="Chuyển Đại số / Hình học" className={`${movingLessons ? 'btn-primary' : 'btn-secondary'} flex items-center gap-2 text-sm disabled:cursor-not-allowed disabled:opacity-50`}>
                <FiRepeat size={16} /> <span className="hidden sm:inline">Chuyển Đại số / Hình học</span></button>
              <button type="button" aria-expanded={showAutoLesson} onClick={() => setShowAutoLesson(value => !value)} title="Tạo từ chủ đề" aria-label="Tạo từ chủ đề" className="btn-secondary flex items-center gap-2 text-sm"><FiZap size={16} /> <span className="hidden sm:inline">Tạo từ chủ đề</span></button>
            </div>
            {showAutoLesson && <div className="mb-3 flex flex-wrap items-end gap-2 rounded-xl border border-gray-200 bg-white p-3">
              <label className="w-28 text-xs font-medium text-gray-600">Lớp
                <select className="input-field mt-1 text-sm" value={autoLessonGrade} onChange={e => { setAutoLessonGrade(e.target.value); setAutoLessonTopic(''); }}>
                  {curriculumGrades.map(grade => <option key={grade} value={grade}>Lớp {grade}</option>)}
                </select>
              </label>
              <label className="min-w-[14rem] flex-1 text-xs font-medium text-gray-600">Chủ đề
                <select className="input-field mt-1 text-sm" value={autoLessonTopic} onChange={e => setAutoLessonTopic(e.target.value)}>
                  <option value="">Chọn chủ đề</option>
                  {autoLessonTopics.map((topic, index) => <option key={`${topic}-${index}`} value={topic}>{topic}</option>)}
                </select>
              </label>
              <label className="w-32 text-xs font-medium text-gray-600">Phần
                <select className="input-field mt-1 text-sm" value={autoLessonSection} onChange={e => setAutoLessonSection(e.target.value)}>
                  {LESSON_SECTIONS.map(section => <option key={section.key} value={section.key}>{section.label}</option>)}
                </select>
              </label>
              <button type="button" onClick={handleAutoCreateLessonFromTopic} disabled={autoCreatingLesson || !autoLessonTopic} className="btn-primary text-sm">{autoCreatingLesson ? 'Đang tạo…' : 'Tạo bài'}</button>
            </div>}
            <LessonBoard key={selectedCourseId} lessons={lessons} loading={lessonsStatus === 'loading'} error={lessonsStatus === 'error'} search={searchLesson}
              homework={homework} moving={movingLessons} onMovingEnd={() => setMovingLessons(false)}
              onRetry={() => setLessonReload(value => value + 1)} onOpen={setSelectedLesson} onEdit={openEditLesson} onView={openLessonAsStudent}
              onDelete={handleDeleteLesson} onToggle={handleToggleLesson} onCreate={openCreateLesson} onMove={moveLessons} onReorder={handleLessonReorder} />
          </div>
          </>}
          {examPickerCourse === selectedCourseId && <CourseExamPicker courseId={selectedCourseId} addedExams={exams}
            onAdded={handleExamsAdded} onClose={() => setExamPickerCourse(null)} />}
          {/* Lesson detail modal */}
          {creatingExam && selectedLesson && (
            <AdminExamEditor
              lessonContext={{
                course: selectedCourse,
                lesson: selectedLesson,
                grade: sortedCourses.find(item => item.course._id === selectedCourseId)?.grade,
              }}
              onSaved={exam => { handleExamsAdded([exam]); setAssignmentVersion(v => v + 1); }}
              onClose={() => setCreatingExam(false)}
            />
          )}
          {selectedLesson && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-center p-6 border-b sticky top-0 z-10 bg-white">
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
                    <button type="button" aria-label="Đóng" title="Đóng (Esc)" className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100" onClick={() => setSelectedLesson(null)}>
                      <FiX size={24} />
                    </button>
                  </div>
                </div>

                <div className="p-6">
                  <p className="mb-5 text-sm text-gray-500">
                    {LESSON_SECTIONS.find(section => section.key === lessonSectionKey(selectedLesson)).label} · Thứ tự {selectedLesson.order}{selectedLesson.duration ? ` · ${selectedLesson.duration} phút` : ''}{selectedLesson.isPublished ? '' : ' · Nháp'}
                  </p>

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

                  <div className="mt-6 border-t pt-6">
                    <LessonAssignments key={selectedLesson._id + assignmentVersion} lessonId={selectedLesson._id}
                      onCreate={() => setCreatingExam(true)} onEdit={openEditExercise} onDelete={handleDeleteExercise} />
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
              <h2 className="font-bold text-lg">Chỉnh sửa bài tập</h2>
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
