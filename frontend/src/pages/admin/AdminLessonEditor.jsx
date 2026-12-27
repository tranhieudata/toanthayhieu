import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { FiArrowLeft, FiSave, FiClock, FiPlus, FiCpu, FiZap, FiBookOpen } from 'react-icons/fi';
import RichTextEditor from '../../components/RichTextEditor';
import PdfUploader from '../../components/PdfUploader';
import AdminExamEditor from './AdminExamEditor';
import LessonReviewEditor from '../../components/LessonReviewEditor';
import { LESSON_SECTIONS, lessonSectionKey } from '../../utils/lessonSections';
import VN_MATH_CURRICULUM from '../../utils/vnMathCurriculum';

const AUTO_SAVE_INTERVAL = 30_000; // 30 giây

function normalizeLessonHtml(html = '') {
  return html
    .replace(/<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi, '')
    .replace(/<div>(?:\s|&nbsp;|<br\s*\/?>)*<\/div>/gi, '')
    .replace(/(?:<br\s*\/?>\s*){2,}/gi, '<br>')
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const emptyLesson = {
  title: '',
  content: '',
  videoUrl: '',
  course: '',
  order: 0,
  section: 'algebra',
  duration: '',
  isPublished: false,
  pdfAttachments: [],
};

export default function AdminLessonEditor() {
  const navigate = useNavigate();
  const { id } = useParams(); // lesson id nếu edit
  const [searchParams] = useSearchParams();
  const courseId = searchParams.get('course'); // courseId nếu create
  const initialSection = lessonSectionKey({ section: searchParams.get('section') });

  const [form, setForm] = useState({ ...emptyLesson, section: initialSection });
  const [courseName, setCourseName] = useState('');
  const [courses, setCourses] = useState([]);
  const [courseLessons, setCourseLessons] = useState([]);
  const [curriculum, setCurriculum] = useState(VN_MATH_CURRICULUM);
  const [loading, setLoading] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const imageUploadingRef = useRef(false);
  useEffect(() => { imageUploadingRef.current = imageUploading; }, [imageUploading]);
  const [fetching, setFetching] = useState(!!id);
  const [autoSaving, setAutoSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState(null);
  const [draftId, setDraftId] = useState(null); // ID bài học nháp tạo ra khi auto-save bài mới
  const [lastCreatedLesson, setLastCreatedLesson] = useState(null);
  const [aiForm, setAiForm] = useState({
    provider: '',
    grade: '',
    chapter: '',
    topic: '',
    description: '',
    mode: 'replace',
  });
  const [aiGenerating, setAiGenerating] = useState(false);

  const [examContext, setExamContext] = useState(null);
  const formRef = useRef(form);
  const draftIdRef = useRef(null);
  useEffect(() => { formRef.current = form; }, [form]);
  useEffect(() => { draftIdRef.current = draftId; }, [draftId]);

  const isEdit = !!id;
  const currentCourseId = isEdit ? form.course : (form.course || courseId);
  const curriculumGrades = Object.keys(curriculum);
  const curriculumForGrade = aiForm.grade ? curriculum[aiForm.grade] : null;
  const chapters = curriculumForGrade ? Object.keys(curriculumForGrade) : [];
  const topics = aiForm.chapter ? curriculumForGrade?.[aiForm.chapter] || [] : [];
  const sortedCourseLessons = [...courseLessons].sort((a, b) => {
    const orderA = Number(a.order) || 0;
    const orderB = Number(b.order) || 0;
    if (orderA !== orderB) return orderA - orderB;
    return String(a.title || '').localeCompare(String(b.title || ''), 'vi');
  });

  const resetCreateForm = (courseIdToUse = currentCourseId, lessons = sortedCourseLessons, clearLastCreated = true) => {
    const nextOrder = lessons.reduce((maxOrder, lesson) => {
      const order = Number(lesson.order) || 0;
      return order > maxOrder ? order : maxOrder;
    }, 0) + 1;

    setForm(prev => ({ ...emptyLesson, section: prev.section, course: courseIdToUse || '', order: nextOrder }));
    setDraftId(null);
    draftIdRef.current = null;
    setLastSaved(null);
    if (clearLastCreated) setLastCreatedLesson(null);
    setAiForm(prev => ({ ...prev, chapter: '', topic: '', description: '' }));
  };

  useEffect(() => {
    api.get('/courses/admin/all').then(res => setCourses(res.data || [])).catch(() => setCourses([]));
    api.get('/settings')
      .then(({ data }) => {
        if (data?.curriculum && Object.keys(data.curriculum).length > 0) setCurriculum(data.curriculum);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    if (isEdit) {
      setFetching(true);
      api.get(`/lessons/${id}`)
        .then(res => {
          if (!active) return;
          const lesson = res.data;
          setForm({
            title: lesson.title || '',
            content: lesson.content || '',
            videoUrl: lesson.videoUrl || '',
            course: lesson.course?._id || lesson.course || '',
            order: lesson.order ?? 0,
            section: lessonSectionKey(lesson),
            duration: lesson.duration || '',
            isPublished: lesson.isPublished || false,
            pdfAttachments: lesson.pdfAttachments || [],
          });
          if (lesson.course?.title) setCourseName(lesson.course.title);
          else if (lesson.course) {
            api.get(`/courses/${lesson.course}`).then(r => { if (active) setCourseName(r.data.title); }).catch(() => {});
          }
        })
        .catch(() => { if (active) toast.error('Không tải được bài học'); })
        .finally(() => { if (active) setFetching(false); });
    } else if (courseId) {
      setForm(prev => ({ ...prev, course: courseId }));
      api.get(`/courses/${courseId}`).then(r => { if (active) setCourseName(r.data.title); }).catch(() => {});
    }
    return () => { active = false; };
  }, [id, courseId, isEdit]);

  useEffect(() => {
    if (!courseName || aiForm.grade) return;
    const match = courseName.match(/(?:lớp|lop|khối|khoi)\s*(6|7|8|9|10|11|12)\b/i) || courseName.match(/\b(6|7|8|9|10|11|12)\b/);
    if (match?.[1] && curriculum[match[1]]) {
      setAiForm(prev => ({ ...prev, grade: match[1] }));
    }
  }, [courseName, aiForm.grade, curriculum]);

  useEffect(() => {
    if (!currentCourseId || courseId || isEdit) return;
    const selected = courses.find(course => course._id === currentCourseId);
    setCourseName(selected?.title || '');
  }, [currentCourseId, courses, courseId, isEdit]);

  useEffect(() => {
    if (!currentCourseId) {
      setCourseLessons([]);
      return;
    }

    api.get(`/lessons?course=${currentCourseId}`)
      .then(res => setCourseLessons(res.data || []))
      .catch(() => setCourseLessons([]));
  }, [currentCourseId]);

  const saveDraft = async (lesson, course) => {
    const payload = { ...lesson, course, isPublished: false };
    if (draftIdRef.current) {
      await api.put('/lessons/' + draftIdRef.current, payload);
    } else {
      const { data } = await api.post('/lessons', payload);
      draftIdRef.current = data._id;
      setDraftId(data._id);
    }
    return draftIdRef.current;
  };

  const openExercise = async () => {
    if (!form.title.trim()) return toast.error('Nhập tiêu đề bài học trước khi tạo bài tập');
    if (!currentCourseId) return toast.error('Vui lòng chọn khóa học');
    const course = courses.find(item => item._id === currentCourseId);
    setAutoSaving(true);
    try {
      const lessonId = id || await saveDraft(form, currentCourseId);
      if (!id) setLastSaved(new Date());
      setExamContext({
        course: course || { _id: currentCourseId, title: courseName },
        lesson: { _id: lessonId, title: form.title },
        grade: Number(aiForm.grade) || null,
      });
    } catch (error) {
      toast.error(error.response?.data?.message || 'Không thể lưu nháp bài học');
    } finally {
      setAutoSaving(false);
    }
  };

  // Auto-save mỗi 30 giây
  useEffect(() => {
    if (fetching || autoSaving || loading || examContext) return undefined;
    const timer = setInterval(async () => {
      const f = formRef.current;
      if (imageUploadingRef.current) return;
      if (!f.title.trim()) return; // Không lưu nháp nếu chưa có tiêu đề

      const courseIdToUse = isEdit ? f.course : (f.course || courseId);
      if (!courseIdToUse) return;

      setAutoSaving(true);
      try {
        if (isEdit) {
          // Bài học đang chỉnh sửa → PUT im lặng
          await api.put(`/lessons/${id}`, f);
        } else {
          await saveDraft(f, courseIdToUse);
        }
        setLastSaved(new Date());
      } catch {
        // Auto-save thất bại, im lặng — không toast để không làm phiền người dùng
      } finally {
        setAutoSaving(false);
      }
    }, AUTO_SAVE_INTERVAL);

    return () => clearInterval(timer);
  }, [id, courseId, isEdit, fetching, autoSaving, loading, examContext]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePickLessonTopic = (chapter, topic) => {
    setAiForm(prev => ({ ...prev, chapter, topic }));
    if (topic) setForm(prev => ({ ...prev, title: topic }));
  };

  const handleGenerateLessonContent = async () => {
    if (!form.title.trim()) return toast.error('Nhập tiêu đề bài học trước khi tạo bằng AI');
    if (!aiForm.provider) return toast.error('Chọn mô hình AI');
    if (!aiForm.grade || !aiForm.chapter || !aiForm.topic) {
      return toast.error('Chọn lớp, phụ lục và chủ đề');
    }

    setAiGenerating(true);
    try {
      const { data } = await api.post('/lessons/generate-content', {
        provider: aiForm.provider,
        title: form.title,
        description: aiForm.description,
        course: currentCourseId,
        grade: aiForm.grade,
        chapter: aiForm.chapter,
        topic: aiForm.topic,
      });

      const generatedContent = normalizeLessonHtml(data.content || '');
      setForm(prev => ({
        ...prev,
        content: aiForm.mode === 'append' && prev.content
          ? normalizeLessonHtml(`${prev.content}<hr>${generatedContent}`)
          : generatedContent,
      }));
      toast.success('Đã chèn nội dung AI vào bài học');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không thể tạo nội dung AI');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (autoSaving || loading) return;
    if (imageUploading) {
      toast.error('Vui lòng chờ tải ảnh xong trước khi lưu bài.');
      return;
    }
    setLoading(true);
    try {
      const courseIdToUse = isEdit ? form.course : (form.course || courseId);
      if (!courseIdToUse) {
        toast.error('Vui lòng chọn khóa học');
        setLoading(false);
        return;
      }

      const submitData = isEdit ? form : { ...form, course: courseIdToUse };
      let savedLesson = null;

      if (isEdit) {
        const { data } = await api.put(`/lessons/${id}`, submitData);
        savedLesson = data;
        toast.success('Cập nhật bài học thành công');
      } else if (draftId) {
        // Bài mới đã được auto-save → PUT nháp với trạng thái cuối cùng
        const { data } = await api.put(`/lessons/${draftId}`, submitData);
        savedLesson = data;
        toast.success('Tạo bài học thành công');
      } else {
        const { data } = await api.post('/lessons', submitData);
        savedLesson = data;
        toast.success('Tạo bài học thành công');
      }
      if (isEdit) {
        navigate(`/admin/content?course=${courseIdToUse}`);
        return;
      }

      setLastCreatedLesson(savedLesson);
      try {
        const { data } = await api.get(`/lessons?course=${courseIdToUse}`);
        const nextLessons = data || [];
        setCourseLessons(nextLessons);
        resetCreateForm(courseIdToUse, nextLessons, false);
      } catch {
        const nextLessons = savedLesson?._id
          ? [...courseLessons.filter(lesson => lesson._id !== savedLesson._id), savedLesson]
          : courseLessons;
        setCourseLessons(nextLessons);
        resetCreateForm(courseIdToUse, nextLessons, false);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi khi lưu bài học');
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <button
          onClick={() => navigate(currentCourseId ? `/admin/content?course=${currentCourseId}` : '/admin/content')}
          className="flex items-center gap-2 text-gray-500 hover:text-gray-800 text-sm transition-colors"
        >
          <FiArrowLeft size={16} /> Quay lại
        </button>
        <div className="flex-1">
          <h1 className="text-xl font-bold text-gray-900">
            {isEdit ? 'Chỉnh sửa bài học' : 'Thêm bài học mới'}
          </h1>
          {courseName && <p className="text-sm text-gray-500 mt-0.5">Khóa học: {courseName}</p>}
        </div>
        {(
          <button
            type="button"
            disabled={loading || autoSaving}
            onClick={() => {
              if (isEdit) navigate(currentCourseId ? `/admin/lessons/new?course=${currentCourseId}` : '/admin/lessons/new');
              else resetCreateForm();
            }}
            className="btn-secondary flex items-center gap-2"
          >
            <FiPlus size={16} /> Thêm bài học mới
          </button>
        )}
        {/* Auto-save indicator */}
        <div className="text-xs text-gray-400 flex items-center gap-1 min-w-max">
          {autoSaving ? (
            <><span className="inline-block w-2 h-2 rounded-full bg-yellow-400 animate-pulse" /> Đang lưu nháp...</>
          ) : lastSaved ? (
            <><FiClock size={12} /> Đã lưu nháp {lastSaved.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</>
          ) : !isEdit ? (
            <span className="text-gray-300">Tự động lưu nháp sau 30s</span>
          ) : null}
        </div>
      </div>

      {!isEdit && lastCreatedLesson && (
        <div className="mb-6 rounded-lg border border-green-100 bg-green-50 px-4 py-3 text-sm text-green-700">
          Đã tạo bài học "{lastCreatedLesson.title || 'Chưa có tiêu đề'}". Form đã sẵn sàng cho bài tiếp theo.
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="card h-fit overflow-hidden xl:sticky xl:top-6">
          <div className="border-b border-gray-100 p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <FiBookOpen className="text-blue-600" /> Bài học đã tạo
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              {courseName || 'Chọn khóa học'} · {sortedCourseLessons.length} bài
            </p>
          </div>

          <div className="max-h-[calc(100vh-220px)] overflow-y-auto p-3">
            {!currentCourseId ? (
              <p className="rounded-lg border border-dashed border-gray-200 p-4 text-sm text-gray-400">
                Chọn khóa học để xem danh sách bài đã tạo.
              </p>
            ) : sortedCourseLessons.length === 0 ? (
              <p className="rounded-lg border border-dashed border-gray-200 p-4 text-sm text-gray-400">
                Khóa học này chưa có bài nào.
              </p>
            ) : (
              <div className="space-y-2">
                {sortedCourseLessons.map((lesson) => {
                  const isCurrent = String(lesson._id) === String(id || draftId);
                  return (
                    <button
                      key={lesson._id}
                      type="button"
                      onClick={() => navigate(`/admin/lessons/${lesson._id}/edit`)}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        isCurrent
                          ? 'border-blue-200 bg-blue-50'
                          : 'border-gray-100 bg-white hover:border-blue-100 hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-gray-900">
                            {lesson.order ? `${lesson.order}. ` : ''}{lesson.title || 'Chưa có tiêu đề'}
                          </p>
                          <p className="mt-1 text-xs text-gray-500">
                            {lesson.duration ? `${lesson.duration} phút` : 'Chưa có thời lượng'}
                          </p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          lesson.isPublished ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                        }`}>
                          {lesson.isPublished ? 'Đã đăng' : 'Nháp'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

      <div className="min-w-0 space-y-6">
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="card p-6 space-y-5">
          {/* Tiêu đề */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Tiêu đề *</label>
            <input
              className="input-field text-base"
              placeholder="Nhập tiêu đề bài học..."
              value={form.title}
              onChange={e => setForm({ ...form, title: e.target.value })}
              required
            />
          </div>

          {!isEdit && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Khóa học *</label>
              <select
                className="input-field"
                value={form.course || courseId || ''}
                onChange={e => {
                  const selected = courses.find(course => course._id === e.target.value);
                  setForm(prev => ({ ...prev, course: e.target.value }));
                  setCourseName(selected?.title || '');
                  setAiForm(prev => ({ ...prev, grade: '', chapter: '', topic: '' }));
                }}
                required
              >
                <option value="">Chọn khóa học</option>
                {courses.map(course => <option key={course._id} value={course._id}>{course.title}</option>)}
              </select>
            </div>
          )}

          {!isEdit && (
            <div className="rounded-lg border border-blue-100 bg-blue-50 p-4 space-y-3">
              <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-blue-900">Chọn lớp và chủ đề bài học</h2>
                  <p className="mt-1 text-xs text-blue-700">Tick một chủ đề để tự điền tiêu đề bài học, sau đó vẫn có thể sửa tiêu đề phía trên.</p>
                </div>
                <label className="block md:w-48">
                  <span className="block text-xs font-medium text-blue-900 mb-1">Lớp</span>
                  <select
                    className="input-field bg-white"
                    value={aiForm.grade}
                    onChange={e => setAiForm(prev => ({ ...prev, grade: e.target.value, chapter: '', topic: '' }))}
                  >
                    <option value="">Chọn lớp</option>
                    {curriculumGrades.map(grade => <option key={grade} value={grade}>Lớp {grade}</option>)}
                  </select>
                </label>
              </div>

              {aiForm.grade && (
                <div className="max-h-72 overflow-y-auto rounded-lg border border-blue-100 bg-white p-3 space-y-3">
                  {chapters.map(chapter => (
                    <div key={chapter}>
                      <p className="text-sm font-semibold text-gray-900">{chapter}</p>
                      <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                        {(curriculumForGrade?.[chapter] || []).map(topic => {
                          const checked = aiForm.chapter === chapter && aiForm.topic === topic;
                          return (
                            <label key={topic} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                              checked ? 'border-blue-400 bg-blue-50 text-blue-800' : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                            }`}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) handlePickLessonTopic(chapter, topic);
                                  else setAiForm(prev => ({ ...prev, chapter: '', topic: '' }));
                                }}
                                className="h-4 w-4"
                              />
                              <span>{topic}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Video URL */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Video URL (YouTube / Vimeo)</label>
            <input
              className="input-field"
              placeholder="https://youtube.com/watch?v=... hoặc https://youtu.be/..."
              value={form.videoUrl}
              onChange={e => setForm({ ...form, videoUrl: e.target.value })}
            />
          </div>

          {/* Thứ tự & Thời lượng & Trạng thái */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="lesson-section" className="block text-sm font-medium text-gray-700 mb-1">Phần</label>
              <select id="lesson-section" className="input-field" value={form.section} onChange={e => setForm({ ...form, section: e.target.value })}>
                {LESSON_SECTIONS.map(section => <option key={section.key} value={section.key}>{section.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Thứ tự</label>
              <input
                type="number"
                className="input-field"
                value={form.order}
                onChange={e => setForm({ ...form, order: Number(e.target.value) })}
                min={0}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Thời lượng (phút)</label>
              <input
                className="input-field"
                placeholder="Ví dụ: 45"
                value={form.duration}
                onChange={e => setForm({ ...form, duration: e.target.value })}
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isPublished}
                  onChange={e => setForm({ ...form, isPublished: e.target.checked })}
                  className="w-4 h-4"
                />
                <span className="text-sm font-medium text-gray-700">Công khai</span>
              </label>
            </div>
          </div>
        </div>

        {/* AI content generator */}
        <div className="card p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                <FiCpu className="text-blue-600" /> Tạo nội dung bằng AI
              </h2>
              <p className="text-xs text-gray-500 mt-1">Chọn mô hình, phụ lục và chủ đề để sinh lý thuyết kèm luyện tập nhỏ.</p>
            </div>
            <select
              className="input-field max-w-[220px]"
              value={aiForm.provider}
              onChange={e => setAiForm(prev => ({ ...prev, provider: e.target.value }))}
            >
              <option value="">Tạo thủ công</option>
              <option value="gemini">Gemini</option>
              <option value="openai">ChatGPT</option>
            </select>
          </div>

          {false && !aiForm.provider && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Lá»›p *</label>
                <select
                  className="input-field"
                  value={aiForm.grade}
                  onChange={e => setAiForm(prev => ({ ...prev, grade: e.target.value, chapter: '', topic: '' }))}
                >
                  <option value="">Chá»n lá»›p</option>
                  {curriculumGrades.map(grade => <option key={grade} value={grade}>Lá»›p {grade}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Phá»¥ lá»¥c *</label>
                <select
                  className="input-field"
                  value={aiForm.chapter}
                  onChange={e => setAiForm(prev => ({ ...prev, chapter: e.target.value, topic: '' }))}
                  disabled={!aiForm.grade}
                >
                  <option value="">Chá»n phá»¥ lá»¥c</option>
                  {chapters.map(chapter => <option key={chapter} value={chapter}>{chapter}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Chá»§ Ä‘á» *</label>
                <select
                  className="input-field"
                  value={aiForm.topic}
                  onChange={e => {
                    const topic = e.target.value;
                    setAiForm(prev => ({ ...prev, topic }));
                    if (topic) setForm(prev => ({ ...prev, title: topic }));
                  }}
                  disabled={!aiForm.chapter}
                >
                  <option value="">Chá»n chá»§ Ä‘á»</option>
                  {topics.map(topic => <option key={topic} value={topic}>{topic}</option>)}
                </select>
              </div>
            </div>
          )}

          {aiForm.provider && (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mô tả chuyên đề học</label>
                <textarea
                  className="input-field resize-none"
                  rows={3}
                  placeholder="Ví dụ: Học sinh cần nắm định nghĩa, cách nhận biết và vận dụng vào bài tập cơ bản..."
                  value={aiForm.description}
                  onChange={e => setAiForm(prev => ({ ...prev, description: e.target.value }))}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Lớp *</label>
                  <select
                    className="input-field"
                    value={aiForm.grade}
                    onChange={e => setAiForm(prev => ({ ...prev, grade: e.target.value, chapter: '', topic: '' }))}
                  >
                    <option value="">Chọn lớp</option>
                    {curriculumGrades.map(grade => <option key={grade} value={grade}>Lớp {grade}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Phụ lục *</label>
                  <select
                    className="input-field"
                    value={aiForm.chapter}
                    onChange={e => setAiForm(prev => ({ ...prev, chapter: e.target.value, topic: '' }))}
                    disabled={!aiForm.grade}
                  >
                    <option value="">Chọn phụ lục</option>
                    {chapters.map(chapter => <option key={chapter} value={chapter}>{chapter}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Chủ đề *</label>
                  <select
                    className="input-field"
                    value={aiForm.topic}
                    onChange={e => {
                      const topic = e.target.value;
                      setAiForm(prev => ({ ...prev, topic }));
                      if (topic) setForm(prev => ({ ...prev, title: topic }));
                    }}
                    disabled={!aiForm.chapter}
                  >
                    <option value="">Chọn chủ đề</option>
                    {topics.map(topic => <option key={topic} value={topic}>{topic}</option>)}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-4 text-sm text-gray-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="ai-insert-mode"
                      checked={aiForm.mode === 'replace'}
                      onChange={() => setAiForm(prev => ({ ...prev, mode: 'replace' }))}
                    />
                    Ghi đè nội dung
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="ai-insert-mode"
                      checked={aiForm.mode === 'append'}
                      onChange={() => setAiForm(prev => ({ ...prev, mode: 'append' }))}
                    />
                    Nối vào cuối
                  </label>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateLessonContent}
                  disabled={aiGenerating || !form.title.trim() || !aiForm.grade || !aiForm.chapter || !aiForm.topic}
                  className="btn-primary flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <FiZap size={16} />
                  {aiGenerating ? 'Đang tạo...' : 'Sinh và chèn nội dung'}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Nội dung - Rich Text Editor */}
        <div className="card p-6">
          <label className="block text-sm font-medium text-gray-700 mb-3">Nội dung bài học</label>
          <RichTextEditor
            onUploadingChange={setImageUploading}
            value={form.content}
            onChange={(html) => setForm(f => ({ ...f, content: html }))}
            placeholder="Nhập nội dung bài học. Dùng nút ƒx để chèn công thức toán..."
          />
        </div>

        {isEdit && (
          <>
        {/* PDF Attachments */}
        <div className="card p-6">
          <label className="block text-sm font-medium text-gray-700 mb-3">Tệp PDF đính kèm</label>
          <PdfUploader
            attachments={form.pdfAttachments || []}
            onAttachmentsChange={(atts) => setForm(f => ({ ...f, pdfAttachments: atts }))}
          />
        </div>

          </>
        )}


        {/* Actions */}
        <div className="flex gap-3 pb-8">
          <button
            type="button"
            onClick={() => navigate('/admin/content')}
            className="btn-secondary flex-1 flex items-center justify-center gap-2"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={loading || autoSaving || imageUploading}
            className="btn-primary flex-1 flex items-center justify-center gap-2"
          >
            <FiSave size={16} />
            {loading ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Tạo bài học'}
          </button>
        </div>
      </form>
        <section className="card mb-5 flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h2 className="font-semibold text-gray-900">Bài tập</h2>
            <p className="mt-1 text-sm text-gray-500">
              {isEdit ? 'Tạo đề kiểm tra cho bài học này.' : 'Bài học sẽ được lưu nháp khi mở trình tạo đề kiểm tra.'}
            </p>
          </div>
          <button type="button" className="btn-primary flex items-center gap-2" onClick={openExercise}
            disabled={loading || autoSaving || imageUploading}>
            <FiPlus /> Tạo bài tập
          </button>
        </section>
        {examContext && <AdminExamEditor lessonContext={examContext} onClose={() => setExamContext(null)} />}
        <div id="garden-review">
          <LessonReviewEditor key={id || draftId || 'new'} lesson={{ _id: id || draftId, title: form.title }} initialOpen={isEdit} />
        </div>
      </div>
      </div>
    </div>
  );
}
