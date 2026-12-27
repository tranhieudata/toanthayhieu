import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { FiPlus, FiBook, FiLayers, FiChevronLeft, FiChevronRight, FiSearch } from 'react-icons/fi';
import { groupExamsByGrade, gradePage, examClassNames, filterAndSortExams } from '../../utils/examList';
import AdminExamComposer from './AdminExamComposer';
import AdminExamActions from '../../components/AdminExamActions';
import AdminExamPreview from '../../components/AdminExamPreview';

const EXAMS_PER_PAGE = 20;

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
  const [filterLevel, setFilterLevel] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [activeTab, setActiveTab] = useState('list');
  const [preview, setPreview] = useState(null);
  const [pages, setPages] = useState({});

  useEffect(() => { setPages({}); }, [search, filterUsage, sortOrder, filterTemplate, filterClass, filterLesson]);

  const loadExams = async ({ resetFilters = false } = {}) => {
    setLoading(true);
    try {
      const params = {};
      if (!resetFilters) {
        if (filterTemplate !== 'all') params.isTemplate = filterTemplate;
        if (filterClass) params.classId = filterClass;
        if (filterLesson) params.lessonId = filterLesson;
      }
      const { data } = await api.get('/exams', { params });
      setExams(data);
    } catch {
      toast.error('Không tải được danh sách đề');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api.get('/classes').then(r => setClasses(r.data || [])).catch(() => {});
    api.get('/lessons', { params: { summary: true } }).then(r => setLessons(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => { loadExams(); }, [filterTemplate, filterClass, filterLesson]); // eslint-disable-line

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

  const matches = filterAndSortExams(exams, search, filterUsage, sortOrder);
  const groups = groupExamsByGrade(matches);
  const selectedGroups = groups.filter(group => !filterLevel || group.label === filterLevel);
  const pageGroups = selectedGroups.map(group => gradePage(group, pages, EXAMS_PER_PAGE, highlightedId));


  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <FiBook className="text-blue-600" /> Quản lý đề thi
        </h1>
        <div className="flex flex-wrap gap-2">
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
            setPages({});
            setHighlightedId(savedExamId);
            loadExams({ resetFilters: true });
          }}
        />
      )}

      {activeTab === 'list' && (
        <>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm grid gap-3 sm:grid-cols-2 xl:grid-cols-4 [&_label]:font-medium [&_label]:text-slate-700 [&_select]:w-full [&_select]:h-10 [&_select]:bg-white [&_input]:h-10">
        <div className="col-span-full flex flex-wrap items-end gap-3">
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
        <div className="col-span-full flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3" role="group" aria-label="Lọc theo khối">
          {[{ label: '', exams: matches }, ...groups].map(group => (
            <button key={group.label} type="button" aria-pressed={filterLevel === group.label}
              onClick={() => setFilterLevel(group.label)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:border-blue-400 aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white">
              {group.label || 'Tất cả khối'}
              <span className="rounded-md bg-slate-500/10 px-1.5 text-xs tabular-nums">{group.exams.length}</span>
            </button>
          ))}
          {filterLevel && !groups.some(group => group.label === filterLevel) && (
            <span className="text-sm text-slate-600">{filterLevel} · 0 đề</span>
          )}
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" /></div>
      ) : pageGroups.length === 0 ? (
        <div className="bg-white rounded-xl shadow-sm p-12 text-center text-gray-400">
          <FiBook className="mx-auto text-4xl mb-3 text-gray-300" />
          <p>{search || filterUsage || filterClass || filterLesson || filterLevel || filterTemplate !== 'all' ? 'Không tìm thấy đề phù hợp. Hãy thử tên khác hoặc thay đổi bộ lọc.' : 'Chưa có đề kiểm tra nào'}</p>
        </div>
      ) : (
        pageGroups.map(group => (
          <section key={group.label} className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <header className="flex items-center gap-3 rounded-t-xl border-b border-blue-100 bg-blue-50 px-4 py-3">
              <FiLayers className="text-blue-600" aria-hidden="true" />
              <h2 className="font-bold text-blue-950">{group.label}</h2>
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-blue-800">
                {group.total > group.exams.length && `${group.first + 1}–${group.first + group.exams.length} / `}
                {group.total} đề
              </span>
            </header>
            <ul className="divide-y divide-slate-100">
              {group.exams.map(exam => {
                const classesText = examClassNames(exam).join(', ');
                const saved = highlightedId === exam._id;
                return (
                  <li key={exam._id} className={saved ? 'bg-blue-50' : 'hover:bg-slate-50'}>
                    <div className="flex items-center gap-2 px-3 py-3 sm:gap-4 sm:px-5">
                      <div className="min-w-0 flex-1">
                        <button onClick={() => setPreview(exam)} aria-haspopup="dialog"
                          className="block w-full text-left text-sm font-semibold text-slate-900 [overflow-wrap:anywhere] hover:text-blue-700 focus-visible:outline-blue-500">
                          {exam.title || 'Đề chưa có tên'}
                        </button>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 empty:hidden">
                          {saved && <span className="font-semibold text-blue-700">Vừa lưu</span>}
                          {exam.homeworkClasses?.length > 0 && <span title={exam.homeworkClasses.map(cls => cls.name).join(', ')} className="rounded-md bg-amber-100 px-2 py-1 font-medium text-amber-900">BTVN</span>}
                          {exam.classSchedules?.some(schedule => schedule.class) && <span title={exam.classSchedules.map(schedule => schedule.class?.name).filter(Boolean).join(', ')} className="rounded-md bg-emerald-100 px-2 py-1 font-medium text-emerald-800">Đề thi</span>}
                          {classesText && <span className="break-words">Lớp: {classesText}</span>}
                          {exam.examPackage?.meta?.duration > 0 && <span>{exam.examPackage.meta.duration} phút</span>}
                          {exam.createdAt && <span>Tạo {new Date(exam.createdAt).toLocaleDateString('vi-VN')}</span>}
                        </div>
                      </div>
                      <AdminExamActions exam={exam} onView={() => setPreview(exam)}
                        editTo={`/admin/exams/${exam._id}/edit`} onDelete={() => handleDelete(exam._id)} deleteDisabled={deleting === exam._id} />
                    </div>
                  </li>
                );
              })}
            </ul>
            <GradePagination label={group.label} page={group.page} totalPages={group.totalPages}
              onChange={page => setPages(prev => ({ ...prev, [group.label]: page }))} />
          </section>
        ))
      )}
        </>
      )}

      {preview && <AdminExamPreview key={preview._id} examId={preview._id} title={preview.title} onClose={() => setPreview(null)} />}
    </div>
  );
}

function GradePagination({ label, page, totalPages, onChange }) {
  return (
    <nav aria-label={`Phân trang ${label}`} className="flex flex-wrap items-center justify-between gap-2 rounded-b-xl border-t border-slate-200 bg-slate-50 px-4 py-2">
      <span className="text-sm text-gray-500">Trang {page} / {totalPages}</span>
      <div className="flex flex-wrap items-center gap-1">
        <button
          onClick={() => onChange(page - 1)}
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
                aria-current={p === page ? "page" : undefined}
                onClick={() => onChange(p)}
                className={`min-w-9 rounded-lg px-3 py-1.5 text-sm font-medium ${p === page ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
              >
                {p}
              </button>
            </span>
          ))}
        <button
          onClick={() => onChange(page + 1)}
          disabled={page === totalPages}
          className="p-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40"
          title="Trang sau"
        >
          <FiChevronRight size={16} />
        </button>
      </div>
    </nav>
  );
}
