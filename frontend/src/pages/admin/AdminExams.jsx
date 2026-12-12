import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { FiPlus, FiBook, FiChevronLeft, FiChevronRight, FiSearch } from 'react-icons/fi';
import { examGradeLabel, examClassNames, filterAndSortExams } from '../../utils/examList';
import AdminExamComposer from './AdminExamComposer';
import AdminExamActions from '../../components/AdminExamActions';
import AdminExamPreview from '../../components/AdminExamPreview';

function getExamTimeStatus(exam) {
  const now = new Date();
  if (exam.startDate && new Date(exam.startDate) > now) return 'upcoming';
  if (exam.endDate && new Date(exam.endDate) < now) return 'ended';
  if (exam.startDate || exam.endDate) return 'active';
  return null; // không giới hạn
}

const TIME_STATUS = {
  upcoming: { label: 'Chưa mở', cls: 'bg-yellow-100 text-yellow-700' },
  active:   { label: 'Đang mở', cls: 'bg-green-100 text-green-700' },
  ended:    { label: 'Đã đóng', cls: 'bg-red-100 text-red-600' },
};

const EXAMS_PER_PAGE = 36;

function fmtDate(d) {
  if (!d) return '';
  const dt = new Date(d);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(dt.getDate())}/${pad(dt.getMonth()+1)} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function examPackageToPlainText(paper) {
  if (!paper) return '';
  const mc = (paper.questions?.multipleChoice || []).map((q, index) => {
    const options = ['A', 'B', 'C', 'D'].map(key => `${key}. ${q.options?.[key] || ''}`).join('\n');
    return `Câu ${q.number || index + 1}. ${q.question || ''}\n${options}`;
  });
  const essay = (paper.questions?.essay || []).map((q, index) => `Bài ${index + 1}. ${q.question || ''}`);
  return [
    paper.title || 'ĐỀ KIỂM TRA',
    paper.meta?.schoolName || '',
    paper.meta ? `Năm học: ${paper.meta.schoolYear || ''} | Môn Toán - Lớp ${paper.meta.grade || ''} | Thời gian: ${paper.meta.duration || ''} phút` : '',
    mc.length ? `I. Phần trắc nghiệm\n${mc.join('\n\n')}` : '',
    essay.length ? `II. Phần tự luận\n${essay.join('\n\n')}` : '',
  ].filter(Boolean).join('\n\n');
}

export default function AdminExams() {
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useState('');
  const [filterUsage, setFilterUsage] = useState('');
  const [sortOrder, setSortOrder] = useState('created');
  const [highlightedId, setHighlightedId] = useState(location.state?.savedExamId || null);
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterTemplate, setFilterTemplate] = useState('all'); // 'all' | 'true' | 'false'
  const [classes, setClasses] = useState([]);
  const [filterClass, setFilterClass] = useState('');
  const [lessons, setLessons] = useState([]);
  const [filterLesson, setFilterLesson] = useState('');
  const [classLevels, setClassLevels] = useState([]);
  const [filterLevel, setFilterLevel] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [levelColors, setLevelColors] = useState({});
  const [activeTab, setActiveTab] = useState('list');
  const [preview, setPreview] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => { setCurrentPage(1); }, [search, filterUsage, sortOrder]);

  const loadExams = async ({ resetFilters = false } = {}) => {
    setLoading(true);
    try {
      const params = {};
      if (!resetFilters) {
        if (filterTemplate !== 'all') params.isTemplate = filterTemplate;
        if (filterClass) params.classId = filterClass;
        if (filterLesson) params.lessonId = filterLesson;
        if (filterLevel) params.levelId = filterLevel;
      }
      const { data } = await api.get('/exams', { params });
      setExams(data);
      setCurrentPage(1);
    } catch {
      toast.error('Không tải được danh sách đề');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api.get('/classes').then(r => setClasses(r.data || [])).catch(() => {});
    api.get('/lessons').then(r => setLessons(r.data || [])).catch(() => {});
    api.get('/levels').then(r => setClassLevels(r.data || [])).catch(() => {});
    // Load difficulty levels colors
    api.get('/settings')
      .then(r => {
        const colorMap = {};
        (r.data.difficultyLevels || []).forEach(level => {
          colorMap[level.name] = `${level.bgColor} ${level.textColor}`;
        });
        setLevelColors(colorMap);
      })
      .catch(() => {});
  }, []);

  useEffect(() => { loadExams(); }, [filterTemplate, filterClass, filterLesson, filterLevel]); // eslint-disable-line

  const handleDelete = async (examId) => {
    if (!window.confirm('Xóa đề kiểm tra này? Tất cả kết quả liên quan cũng sẽ bị xóa.')) return;
    setDeleting(examId);
    try {
      await api.delete(`/exams/${examId}`);
      toast.success('Đã xóa đề kiểm tra');
      loadExams();
    } catch {
      toast.error('Lỗi xóa đề');
    } finally {
      setDeleting(null);
    }
  };

  const totalPoints = (exam) => exam.levels?.reduce((s, l) => s + l.totalPoints, 0) ?? 0;
  const visibleExams = filterAndSortExams(exams, search, filterUsage, sortOrder);
  const totalPages = Math.max(1, Math.ceil(visibleExams.length / EXAMS_PER_PAGE));
  const page = Math.min(currentPage, totalPages);
  const pageStart = (page - 1) * EXAMS_PER_PAGE;
  const pageEnd = Math.min(pageStart + EXAMS_PER_PAGE, visibleExams.length);
  const paginatedExams = visibleExams.slice(pageStart, pageEnd);


  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <FiBook className="text-blue-600" /> Tạo Đề
        </h1>
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('compose')}
            className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 text-sm font-medium"
          >
            <FiPlus /> Soạn đề AI
          </button>
        <button
          onClick={() => navigate('/admin/exams/new')}
          className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 text-sm font-medium"
        >
          <FiPlus /> Tạo đề mới
        </button>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm p-1 inline-flex gap-1">
        <button
          onClick={() => setActiveTab('list')}
          className={`px-4 py-2 rounded-md text-sm font-medium ${activeTab === 'list' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
        >
          Ngân hàng đề
        </button>
        <button
          onClick={() => setActiveTab('compose')}
          className={`px-4 py-2 rounded-md text-sm font-medium ${activeTab === 'compose' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
        >
          Soạn đề
        </button>
      </div>

      {activeTab === 'compose' && (
        <AdminExamComposer
          onSaved={(savedExamId) => {
            setActiveTab('list');
            setFilterTemplate('all');
            setFilterClass('');
            setFilterLesson('');
            setFilterLevel('');
            setFilterUsage('');
            setSearch('');
            setSortOrder('created');
            setHighlightedId(savedExamId);
            loadExams({ resetFilters: true });
          }}
        />
      )}

      {activeTab === 'list' && (
        <>

      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm p-4 flex flex-wrap gap-4 items-center">
        <div className="w-full flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-0 basis-60">
            <label htmlFor="exam-search" className="text-xs text-gray-500 block mb-1">Tìm đề</label>
            <div className="relative">
              <FiSearch className="absolute left-3 top-2.5 text-gray-400" aria-hidden="true" />
              <input id="exam-search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Tìm theo tên đề…" className="w-full border border-gray-300 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>
          <div>
            <label htmlFor="exam-sort" className="text-xs text-gray-500 block mb-1">Sắp xếp</label>
            <select id="exam-sort" value={sortOrder} onChange={e => setSortOrder(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="created">Mới tạo gần đây</option>
              <option value="updated">Mới chỉnh sửa gần đây</option>
              <option value="title">Tên đề A–Z</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="exam-usage" className="text-xs text-gray-500 block mb-1">Hình thức giao</label>
          <select id="exam-usage" value={filterUsage} onChange={e => setFilterUsage(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
            <option value="">Tất cả hình thức</option>
            <option value="homework">BTVN</option>
            <option value="exam">Đề Thi</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">Loại đề</label>
          <select
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={filterTemplate}
            onChange={e => setFilterTemplate(e.target.value)}
          >
            <option value="all">Tất cả</option>
            <option value="false">Đề thường</option>
            <option value="true">Ngân hàng đề</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">Lớp Học</label>
          <select
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={filterClass}
            onChange={e => setFilterClass(e.target.value)}
          >
            <option value="">Tất cả lớp</option>
            {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
        </div>
        <div className="min-w-0 max-w-full">
          <label className="text-xs text-gray-500 block mb-1">Bài học</label>
          <select
            className="max-w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={filterLesson}
            onChange={e => setFilterLesson(e.target.value)}
          >
            <option value="">Tất cả bài học</option>
            {lessons.map(l => <option key={l._id} value={l._id}>{l.title}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">Khối</label>
          <select
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={filterLevel}
            onChange={e => setFilterLevel(e.target.value)}
          >
            <option value="">Tất cả khối</option>
            {classLevels.map(l => <option key={l._id} value={l._id}>{l.name}</option>)}
          </select>
        </div>
        <div className="ml-auto text-sm text-gray-500">
          {visibleExams.length ? `${pageStart + 1}-${pageEnd} / ${visibleExams.length} đề` : '0 đề'}
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" /></div>
      ) : visibleExams.length === 0 ? (
        <div className="bg-white rounded-xl shadow-sm p-12 text-center text-gray-400">
          <FiBook className="mx-auto text-4xl mb-3 text-gray-300" />
          <p>{search || filterUsage || filterClass || filterLesson || filterLevel || filterTemplate !== 'all' ? 'Không tìm thấy đề phù hợp. Hãy thử tên khác hoặc thay đổi bộ lọc.' : 'Chưa có đề kiểm tra nào'}</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm">
          <div className="divide-y divide-gray-100">
            {paginatedExams.map((exam, index) => (
              <div
                key={exam._id}
                className={`group flex items-center gap-2 sm:gap-3 px-3 py-1.5 hover:bg-blue-50/60 ${highlightedId === exam._id ? 'bg-blue-50 ring-1 ring-inset ring-blue-200' : ''}`}
              >
                <span className="w-9 shrink-0 text-right text-xs text-gray-400">{pageStart + index + 1}</span>
                <div className="min-w-0 flex-1 flex items-center gap-3 overflow-x-auto whitespace-nowrap">
                  <div className="flex shrink-0 items-center gap-1.5 text-xs">
                    {exam.homeworkClasses?.length > 0 && <span title={`Bài tập: ${exam.homeworkClasses.map(cls => cls.name).join(', ')}`} className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">BTVN</span>}
                    {exam.classSchedules?.some(schedule => schedule.class) && <span title={`Giao đề: ${exam.classSchedules.map(schedule => schedule.class?.name).filter(Boolean).join(', ')}`} className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">Đề Thi</span>}
                    {examGradeLabel(exam) && <span className="rounded-full bg-blue-50 px-2 py-0.5 font-medium text-blue-700">{examGradeLabel(exam)}</span>}
                    {highlightedId === exam._id && <span className="text-blue-600 font-medium">Vừa lưu</span>}
                  </div>
                  <button onClick={() => setPreview(exam)} aria-haspopup="dialog" title={exam.title || 'Tạo Đề'} className="min-w-48 flex-1 truncate text-left text-sm font-medium text-gray-900 hover:text-blue-700 focus-visible:outline-blue-500">
                    {exam.title || 'Tạo Đề'}
                  </button>
                  <p className="flex shrink-0 items-center gap-3 text-xs text-gray-500">
                    {examClassNames(exam).length > 0 && <span className="max-w-48 truncate" title={`Lớp: ${examClassNames(exam).join(', ')}`}>Lớp: {examClassNames(exam).join(', ')}</span>}
                    {exam.examPackage?.meta?.duration && <span>{exam.examPackage.meta.duration} phút</span>}
                    {exam.createdAt && <span>Tạo {new Date(exam.createdAt).toLocaleDateString('vi-VN')}</span>}
                  </p>
                </div>
                <AdminExamActions exam={exam} onView={() => setPreview(exam)}
                  editTo={`/admin/exams/${exam._id}/edit`} onDelete={() => handleDelete(exam._id)} deleteDisabled={deleting === exam._id} />
              </div>
            ))}
          </div>
        </div>
      )}
      {!loading && visibleExams.length > EXAMS_PER_PAGE && (
        <div className="flex items-center justify-between bg-white rounded-xl shadow-sm px-4 py-3">
          <span className="text-sm text-gray-500">Trang {page} / {totalPages}</span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="p-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40"
              title="Trang trước"
            >
              <FiChevronLeft size={16} />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
              .map((p, idx, arr) => (
                <span key={p} className="flex items-center">
                  {idx > 0 && p - arr[idx - 1] > 1 && <span className="px-2 text-gray-400">...</span>}
                  <button
                    onClick={() => setCurrentPage(p)}
                    className={`min-w-9 rounded-lg px-3 py-1.5 text-sm font-medium ${p === page ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
                  >
                    {p}
                  </button>
                </span>
              ))}
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="p-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40"
              title="Trang sau"
            >
              <FiChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
        </>
      )}

      {preview && <AdminExamPreview key={preview._id} examId={preview._id} title={preview.title} onClose={() => setPreview(null)} />}
    </div>
  );
}
