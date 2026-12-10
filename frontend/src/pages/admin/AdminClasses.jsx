import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { FiPlus, FiEdit2, FiTrash2, FiX, FiUsers, FiArrowLeft, FiSearch, FiUserPlus, FiBarChart2 } from 'react-icons/fi';
import ClassWeeklyLessons from '../../components/ClassWeeklyLessons';

import { currentYear, gradeFromBirthYear } from '../../utils/classGrade';
const days = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

function ClassBirthYearField({ value, onChange }) {
  const year = currentYear(), grade = gradeFromBirthYear(value);
  return <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
    <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="class-birth-year">Năm sinh của học sinh trong lớp</label>
    <input id="class-birth-year" type="number" className="input-field" min={1900} max={year} step={1} value={value ?? ''} onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))} placeholder={`Ví dụ: ${year - 11}`} />
    <p className="mt-2 text-sm font-semibold text-blue-700" aria-live="polite">{grade ? `Khối hiện tại: Khối ${grade} · Năm ${year}` : value ? `Năm ${year}: chưa thuộc khối 1–12` : 'Nhập năm sinh chung để tự nhận diện khối lớp.'}</p>
    <p className="mt-1 text-xs text-gray-500">Khối = năm hiện tại − năm sinh − 5 (6 tuổi vào lớp 1). Khối tự tăng theo năm; đấu trường tự lấy câu hỏi đúng khối. Thông tin này áp dụng cho lớp, không thay đổi ngày sinh trong tài khoản học sinh.</p>
  </div>;
}

function formatScore(value) {
  if (value == null || Number.isNaN(Number(value))) return '-';
  return Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
}

function getEntityId(entity) {
  return entity?._id || entity || '';
}

function classStudentRows(detail, enrollments) {
  const roster = new Map((detail.students || []).map(student => [String(getEntityId(student)), student]));
  const rows = enrollments.map(enrollment => {
    const studentId = String(getEntityId(enrollment.student));
    const student = roster.get(studentId);
    roster.delete(studentId);
    return { ...enrollment, joinedOn: student?.joinedOn || enrollment.joinedOn };
  });
  return [...rows, ...Array.from(roster, ([studentId, student]) => ({
    _id: studentId, student, joinedOn: student.joinedOn,
  }))];
}

function StudentScoreChart({ scores, color = 'blue' }) {
  const barColor = color === 'emerald' ? 'bg-emerald-500' : 'bg-blue-500';
  const softColor = color === 'emerald' ? 'bg-emerald-50 border-emerald-100' : 'bg-blue-50 border-blue-100';

  if (!scores.length) {
    return <div className="text-xs text-gray-400">Chưa có dữ liệu</div>;
  }

  return (
    <div className={`h-24 rounded-lg border ${softColor} px-3 py-2 overflow-x-auto`}>
      <div className="flex h-full min-w-max items-end gap-2">
        {scores.map((item) => {
          const maxScore = Number(item.maxScore) || 10;
          const hasScore = item.score != null;
          const percent = hasScore ? Math.max(4, Math.min(100, (Number(item.score) / maxScore) * 100)) : 4;
          return (
            <div key={item.homework || item.exam} className="flex w-8 flex-col items-center justify-end gap-1">
              <div
                title={`${item.title}: ${hasScore ? `${formatScore(item.score)}/${formatScore(maxScore)}` : 'Chưa chấm'}`}
                className={`w-5 rounded-t ${hasScore ? barColor : 'bg-gray-300'}`}
                style={{ height: `${percent}%` }}
              />
              <span className="w-8 truncate text-center text-[10px] font-medium text-gray-500">
                {hasScore ? formatScore(item.score) : '-'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const emptyForm = {
  name: '', description: '', birthYear: null, courses: [], schedules: [],
  startDate: '', endDate: '', maxStudents: 30, isActive: true, feePerSession: 0
};

export default function AdminClasses() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [classes, setClasses] = useState([]);
  const [courses, setCourses] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [addSchedule, setAddSchedule] = useState({ dayOfWeek: 1, startTime: '', endTime: '', room: '' });

  // Detail view
  const [selectedClass, setSelectedClass] = useState(null);
  const [activeTab, setActiveTab] = useState('lessons');
  const [classDetail, setClassDetail] = useState(null);
  const [classEnrollments, setClassEnrollments] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const detailRequest = useRef(0);
  const [classStats, setClassStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);

  // Add student to class modal
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [autoOpenedClassId, setAutoOpenedClassId] = useState('');

  const load = () => api.get('/classes').then(res => setClasses(res.data));

  useEffect(() => {
    load();
    api.get('/courses/admin/all').then(res => setCourses(res.data));
  }, []);

  useEffect(() => {
    if (selectedClass && activeTab === 'stats' && !classStats && !statsLoading) {
      loadClassStats(selectedClass._id);
    }
  }, [selectedClass, activeTab, classStats, statsLoading]);

  useEffect(() => {
    const classId = searchParams.get('classId');
    const tab = searchParams.get('tab') || 'lessons';
    if (!classId || autoOpenedClassId === classId || classes.length === 0) return;

    const cls = classes.find((item) => item._id === classId);
    if (!cls) return;
    setAutoOpenedClassId(classId);
    setActiveTab(tab);
    openClassDetail(cls, tab);
  }, [classes, searchParams, autoOpenedClassId]);

  const openCreate = () => { setForm(emptyForm); setEditId(null); setModal(true); };
  const openEdit = (c) => {
    setForm({
      name: c.name, description: c.description, birthYear: c.birthYear ?? null,
      courses: c.courses.map(x => x._id || x),
      schedules: c.schedules || [],
      startDate: c.startDate ? c.startDate.substring(0, 10) : '',
      endDate: c.endDate ? c.endDate.substring(0, 10) : '',
      maxStudents: c.maxStudents, isActive: c.isActive,
      feePerSession: c.feePerSession || 0
    });
    setEditId(c._id); setModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault(); setLoading(true);
    try {
      const response = editId ? await api.put(`/classes/${editId}`, form) : await api.post('/classes', form);
      if ((response.data.birthYear ?? null) !== (form.birthYear ?? null)) throw new Error('Máy chủ chưa lưu được năm sinh. Cần cập nhật hoặc khởi động lại backend rồi thử lại.');
      toast.success(editId ? 'Cập nhật lớp học thành công' : 'Tạo lớp học thành công');
      setModal(false); load();
      return response.data;
    } catch (err) { toast.error(err.response?.data?.message || err.message || 'Có lỗi xảy ra'); }
    finally { setLoading(false); }
  };

  const handleDelete = async (id) => {
    if (!confirm('Xóa lớp học này?')) return;
    try { await api.delete(`/classes/${id}`); toast.success('Xóa thành công'); load(); }
    catch { toast.error('Xóa thất bại'); }
  };

  const toggleCourse = (id) => {
    setForm(f => ({ ...f, courses: f.courses.includes(id) ? f.courses.filter(c => c !== id) : [...f.courses, id] }));
  };

  const addSch = () => {
    if (!addSchedule.startTime || !addSchedule.endTime) return toast.error('Vui lòng nhập thời gian');
    setForm(f => ({ ...f, schedules: [...f.schedules, { ...addSchedule }] }));
    setAddSchedule({ dayOfWeek: 1, startTime: '', endTime: '', room: '' });
  };

  const removeSch = (i) => setForm(f => ({ ...f, schedules: f.schedules.filter((_, idx) => idx !== i) }));

  const fetchClassRoster = async (classId) => {
    const [detailRes, enrollRes] = await Promise.all([
      api.get(`/classes/${classId}`),
      api.get(`/class-enrollments?classId=${classId}&status=approved`),
    ]);
    return { detail: detailRes.data, rows: classStudentRows(detailRes.data, enrollRes.data.enrollments || []) };
  };

  // --- Detail view ---
  const openClassDetail = async (cls, tab = 'lessons') => {
    const requestId = ++detailRequest.current;
    setSelectedClass(cls);
    setActiveTab(tab);
    setDetailLoading(true);
    setClassDetail(null);
    setClassEnrollments([]);
    setClassStats(null);
    try {
      const { detail, rows } = await fetchClassRoster(cls._id);
      if (requestId !== detailRequest.current) return;
      setClassDetail(detail);

      setClassEnrollments(rows);
    } catch {
      if (requestId === detailRequest.current) toast.error('Không thể tải dữ liệu lớp học');
    } finally {
      if (requestId === detailRequest.current) setDetailLoading(false);
    }
  };

  const updateLessonVisibility = (classId, lessonId, { isVisible, autoOpenAt }) => {
    setClassDetail(current => {
      if (current?._id !== classId) return current;
      const visibility = (current.lessonVisibility || []).filter(item => String(item.lesson?._id || item.lesson) !== lessonId);
      return { ...current, lessonVisibility: [...visibility, { lesson: lessonId, isVisible, autoOpenAt }] };
    });
  };

  const loadClassStats = async (classId = selectedClass?._id) => {
    if (!classId) return;
    setStatsLoading(true);
    try {
      const { data } = await api.get(`/classes/${classId}/stats`);
      setClassStats(data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không thể tải thống kê lớp');
    } finally {
      setStatsLoading(false);
    }
  };

  const handleStudentSearch = async (q) => {
    setStudentSearch(q);
    if (!q.trim()) { setSearchResults([]); return; }
    setSearchLoading(true);
    try {
      const { data } = await api.get(`/users?role=student&search=${encodeURIComponent(q)}&limit=10`);
      setSearchResults(data.users || []);
    } catch { setSearchResults([]); }
    finally { setSearchLoading(false); }
  };

  const handleAdminAddStudent = async (studentId) => {
    try {
      await api.post('/class-enrollments/admin-add', { classId: selectedClass._id, studentId });
      toast.success('Đã thêm học sinh vào lớp');
      const { rows } = await fetchClassRoster(selectedClass._id);
      setClassEnrollments(rows);
      setClassStats(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi thêm học sinh');
    }
  };

  const handleAdminRemoveStudent = async (studentId, studentName) => {
    if (!studentId) return toast.error('Không tìm thấy mã học sinh để xóa khỏi lớp');
    if (!confirm(`Xóa ${studentName} khỏi lớp?`)) return;
    try {
      await api.post('/class-enrollments/admin-remove', { classId: selectedClass._id, studentId });
      toast.success('Đã xóa học sinh khỏi lớp');
      const { rows } = await fetchClassRoster(selectedClass._id);
      setClassEnrollments(rows);
      setClassStats(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi xóa học sinh');
    }
  };

  // --- Detail view UI ---
  if (selectedClass) {
    return (
      <div>
        {/* Header */}
        <div className="flex items-center gap-4 mb-6">
          <button
            onClick={() => {
              ++detailRequest.current;
              setSelectedClass(null);
              setSearchParams({});
            }}
            className="btn-secondary flex items-center gap-2"
          >
            <FiArrowLeft /> Quay lại
          </button>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{selectedClass.name}</h1>
            <p className="text-sm text-gray-500">{selectedClass.description}</p>
          </div>
          <div className="ml-auto flex gap-2">
            <button onClick={() => { openEdit(selectedClass); }} className="btn-secondary flex items-center gap-1 text-sm">
              <FiEdit2 /> Sửa lớp
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 border-b">
          {[['lessons', 'Bài học theo lớp'], ['students', 'Học sinh'], ['stats', 'Thống kê']].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === key ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {detailLoading ? (
          <div className="text-center py-12 text-gray-500">Đang tải...</div>
        ) : (
          <>
            {classDetail?._id === selectedClass._id && (
              <div hidden={activeTab !== 'lessons'}>
                <ClassWeeklyLessons key={classDetail._id} classroom={classDetail} onVisibilityChange={updateLessonVisibility} />
              </div>
            )}

            {/* Students tab */}
            {activeTab === 'students' && (
              <div className="space-y-3">
                <div className="flex justify-end">
                  <button
                    onClick={() => { setStudentSearch(''); setSearchResults([]); setShowAddStudent(true); }}
                    className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                  ><FiUserPlus /> Thêm học sinh</button>
                </div>
                <div className="card overflow-x-auto">
                  {classEnrollments.length === 0 ? (
                    <div className="p-8 text-center text-gray-500">
                      <FiUsers size={40} className="mx-auto mb-3 text-gray-300" />
                      <p>Chưa có học sinh nào trong lớp</p>
                    </div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b">
                        <tr>
                          {['#', 'Học sinh', 'Email', 'Ngày nhập học', ''].map(h => (
                            <th key={h} className="text-left px-4 py-3 font-medium text-gray-600">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {classEnrollments.map((en, idx) => {
                          const studentId = getEntityId(en.student);
                          const studentName = en.student?.name || en.studentName || 'Học sinh đã xóa';
                          const studentEmail = en.student?.email || en.studentEmail || '';
                          const isDeletedStudent = !en.student?._id;
                          return (
                            <tr key={en._id} className="hover:bg-gray-50">
                              <td className="px-4 py-3 text-gray-400">{idx + 1}</td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  {en.student?.avatar ? (
                                    <img src={en.student.avatar} className="w-7 h-7 rounded-full object-cover" alt="" />
                                  ) : (
                                    <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 text-xs font-bold">
                                      {studentName?.[0]?.toUpperCase() || '?'}
                                    </div>
                                  )}
                                  <span className="font-medium text-gray-900">{studentName}</span>
                                  {isDeletedStudent && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500">Đã xóa</span>}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-gray-500">{studentEmail || '-'}</td>
                              <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{en.joinedOn ? en.joinedOn.split('-').reverse().join('/') : 'Chưa đặt'}</td>
                              <td className="px-4 py-3">
                                <button
                                  onClick={() => handleAdminRemoveStudent(studentId, studentName)}
                                  className="text-xs text-red-500 hover:text-red-700 border border-red-200 hover:border-red-400 rounded px-2 py-1"
                                ><FiTrash2 /></button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {/* Stats tab */}
            {activeTab === 'stats' && (
              <div className="space-y-4">
                {statsLoading ? (
                  <div className="text-center py-12 text-gray-500">Đang tải thống kê...</div>
                ) : !classStats ? (
                  <div className="card p-8 text-center text-gray-500">
                    <FiBarChart2 size={40} className="mx-auto mb-3 text-gray-300" />
                    <p>Chưa tải được thống kê</p>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="card p-4">
                        <p className="text-xs font-medium uppercase text-gray-400">Học sinh</p>
                        <p className="mt-1 text-2xl font-bold text-gray-900">{classStats.students?.length || 0}</p>
                      </div>
                      <div className="card p-4">
                        <p className="text-xs font-medium uppercase text-gray-400">Bài tập</p>
                        <p className="mt-1 text-2xl font-bold text-blue-600">{classStats.homeworks?.length || 0}</p>
                      </div>
                      <div className="card p-4">
                        <p className="text-xs font-medium uppercase text-gray-400">Bài kiểm tra</p>
                        <p className="mt-1 text-2xl font-bold text-emerald-600">{classStats.exams?.length || 0}</p>
                      </div>
                    </div>

                    <div className="card overflow-hidden">
                      {(classStats.students || []).length === 0 ? (
                        <div className="p-8 text-center text-gray-500">
                          <FiUsers size={40} className="mx-auto mb-3 text-gray-300" />
                          <p>Chưa có học sinh nào trong lớp</p>
                        </div>
                      ) : (
                        <div className="divide-y">
                          <div className="hidden bg-gray-50 px-4 py-3 text-xs font-semibold uppercase text-gray-500 lg:grid lg:grid-cols-[240px_1fr_1fr_110px] lg:gap-4">
                            <span>Học sinh</span>
                            <span>Điểm bài tập</span>
                            <span>Điểm kiểm tra</span>
                            <span>Trung bình</span>
                          </div>
                          {classStats.students.map(student => (
                            <div key={student._id} className="grid gap-4 px-4 py-4 lg:grid-cols-[240px_1fr_1fr_110px] lg:items-center">
                              <div className="flex items-center gap-3">
                                {student.avatar ? (
                                  <img src={student.avatar} className="h-9 w-9 rounded-full object-cover" alt="" />
                                ) : (
                                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-600">
                                    {student.name?.[0]?.toUpperCase() || '?'}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-gray-900">{student.name}</p>
                                  <p className="truncate text-xs text-gray-400">{student.email}</p>
                                </div>
                              </div>
                              <div>
                                <p className="mb-1 text-xs font-medium text-gray-500 lg:hidden">Điểm bài tập</p>
                                <StudentScoreChart scores={student.homeworkScores || []} color="blue" />
                              </div>
                              <div>
                                <p className="mb-1 text-xs font-medium text-gray-500 lg:hidden">Điểm kiểm tra</p>
                                <StudentScoreChart scores={student.examScores || []} color="emerald" />
                              </div>
                              <div className="flex gap-2 lg:block">
                                <div className="rounded-lg bg-blue-50 px-3 py-2 text-center">
                                  <p className="text-[10px] font-medium uppercase text-blue-400">BT</p>
                                  <p className="text-sm font-bold text-blue-700">{formatScore(student.averageHomework)}</p>
                                </div>
                                <div className="rounded-lg bg-emerald-50 px-3 py-2 text-center lg:mt-2">
                                  <p className="text-[10px] font-medium uppercase text-emerald-400">KT</p>
                                  <p className="text-sm font-bold text-emerald-700">{formatScore(student.averageExam)}</p>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* Edit modal */}
        {modal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center p-6 border-b sticky top-0 bg-white">
                <h2 className="font-bold text-lg">Chỉnh sửa lớp học</h2>
                <button onClick={() => setModal(false)}><FiX /></button>
              </div>
              <form onSubmit={async (e) => { const saved = await handleSubmit(e); if (saved) setSelectedClass(prev => ({ ...prev, ...form, birthYear: saved.birthYear, currentGrade: saved.currentGrade })); }} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tên lớp *</label>
                  <input className="input-field" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
                </div>
                <ClassBirthYearField value={form.birthYear} onChange={birthYear => setForm(previous => ({ ...previous, birthYear }))} />
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Mô tả</label>
                  <textarea className="input-field" rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Ngày bắt đầu</label>
                    <input type="date" className="input-field" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Ngày kết thúc</label>
                    <input type="date" className="input-field" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Số học sinh tối đa</label>
                    <input type="number" className="input-field" value={form.maxStudents} onChange={e => setForm({ ...form, maxStudents: Number(e.target.value) })} min={1} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Học phí / buổi (VNĐ)</label>
                    <input type="number" className="input-field" value={form.feePerSession} onChange={e => setForm({ ...form, feePerSession: Number(e.target.value) })} min={0} />
                  </div>
                </div>
                {/* Courses */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Khóa học trong lớp</label>
                  <div className="grid grid-cols-2 gap-2 max-h-32 overflow-y-auto">
                    {courses.map(c => (
                      <label key={c._id} className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer text-sm ${form.courses.includes(c._id) ? 'bg-blue-50 border-blue-300' : 'border-gray-200'}`}>
                        <input type="checkbox" checked={form.courses.includes(c._id)} onChange={() => toggleCourse(c._id)} />
                        <span className="truncate">{c.title}</span>
                      </label>
                    ))}
                  </div>
                </div>
                {/* Schedules */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Lịch học</label>
                  {form.schedules.map((s, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm bg-blue-50 rounded-lg px-3 py-2 mb-2">
                      <span className="flex-1">{days[s.dayOfWeek]}: {s.startTime} - {s.endTime} {s.room && `(${s.room})`}</span>
                      <button type="button" onClick={() => removeSch(i)} className="text-red-500"><FiX /></button>
                    </div>
                  ))}
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <select className="input-field text-sm" value={addSchedule.dayOfWeek} onChange={e => setAddSchedule({ ...addSchedule, dayOfWeek: Number(e.target.value) })}>
                      {days.map((d, i) => <option key={i} value={i}>{d}</option>)}
                    </select>
                    <input className="input-field text-sm" type="time" value={addSchedule.startTime} onChange={e => setAddSchedule({ ...addSchedule, startTime: e.target.value })} placeholder="Giờ bắt đầu" />
                    <input className="input-field text-sm" type="time" value={addSchedule.endTime} onChange={e => setAddSchedule({ ...addSchedule, endTime: e.target.value })} placeholder="Giờ kết thúc" />
                    <input className="input-field text-sm" value={addSchedule.room} onChange={e => setAddSchedule({ ...addSchedule, room: e.target.value })} placeholder="Phòng học" />
                  </div>
                  <button type="button" onClick={addSch} className="btn-secondary text-sm mt-2 w-full">+ Thêm lịch</button>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.isActive} onChange={e => setForm({ ...form, isActive: e.target.checked })} className="w-4 h-4" />
                  <span className="text-sm font-medium text-gray-700">Đang hoạt động</span>
                </label>
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setModal(false)} className="btn-secondary flex-1">Hủy</button>
                  <button type="submit" disabled={loading} className="btn-primary flex-1">{loading ? 'Đang lưu...' : 'Lưu'}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Add Student Modal */}
        {showAddStudent && (() => {
          const enrolledIds = new Set(classEnrollments.map(en => en.student?._id || en.student));
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setShowAddStudent(false)}>
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between px-5 py-4 border-b">
                  <h2 className="font-semibold text-gray-800 flex items-center gap-2">
                    <FiUserPlus /> Thêm học sinh — {selectedClass.name}
                  </h2>
                  <button onClick={() => setShowAddStudent(false)} className="text-gray-400 hover:text-gray-700"><FiX /></button>
                </div>
                <div className="p-4 space-y-3">
                  <div className="relative">
                    <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      autoFocus
                      type="text"
                      className="w-full border border-gray-300 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Tìm theo tên hoặc email..."
                      value={studentSearch}
                      onChange={e => handleStudentSearch(e.target.value)}
                    />
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y rounded-lg border border-gray-100">
                    {searchLoading && (
                      <p className="text-center text-sm text-gray-400 py-6">Đang tìm...</p>
                    )}
                    {!searchLoading && studentSearch && searchResults.length === 0 && (
                      <p className="text-center text-sm text-gray-400 py-6">Không tìm thấy học sinh</p>
                    )}
                    {!searchLoading && !studentSearch && (
                      <p className="text-center text-sm text-gray-400 py-6">Nhập tên hoặc email để tìm học sinh</p>
                    )}
                    {searchResults.map(u => {
                      const alreadyIn = enrolledIds.has(u._id);
                      return (
                        <div key={u._id} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
                          {u.avatar ? (
                            <img src={u.avatar} className="w-8 h-8 rounded-full object-cover" alt="" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 text-sm font-bold">
                              {u.name?.[0]?.toUpperCase()}
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-gray-900 truncate">{u.name}</p>
                            <p className="text-xs text-gray-400 truncate">{u.email}</p>
                          </div>
                          {alreadyIn ? (
                            <span className="text-xs text-green-600 bg-green-50 px-2 py-1 rounded-full font-medium whitespace-nowrap">Đã trong lớp</span>
                          ) : (
                            <button
                              onClick={() => handleAdminAddStudent(u._id)}
                              className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-medium whitespace-nowrap"
                            >+ Thêm</button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  // --- List view ---
  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Quản lý lớp học</h1>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2"><FiPlus /> Thêm lớp học</button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {classes.map(cls => (
          <div
            key={cls._id}
            className="card p-5 cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => {
              setSearchParams({ classId: cls._id, tab: 'lessons' });
              openClassDetail(cls);
            }}
          >
            <div className="flex justify-between items-start mb-3">
              <h3 className="font-semibold text-gray-900">{cls.name}</h3>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cls.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                {cls.isActive ? 'Đang hoạt động' : 'Đã kết thúc'}
              </span>
            </div>
            <p className="text-sm text-gray-500 mb-3">{cls.description}</p>
            <p className="text-xs text-blue-700 mb-3">{cls.birthYear ? `Năm sinh ${cls.birthYear} · ${gradeFromBirthYear(cls.birthYear) ? `Khối ${gradeFromBirthYear(cls.birthYear)}` : 'Ngoài khối 1–12'} (${currentYear()})` : 'Chưa có năm sinh để tự nhận diện khối'}</p>
            <div className="flex items-center gap-2 text-sm text-gray-600 mb-3">
              
              <FiUsers /> <span>{cls.students.length || 0}/{cls.maxStudents} học sinh</span>
            </div>
            {cls.schedules?.length > 0 && (
              <div className="text-xs text-gray-500 mb-3">
                {cls.schedules.map((s, i) => (
                  <div key={i}>{days[s.dayOfWeek]}: {s.startTime} - {s.endTime} {s.room && `(${s.room})`}</div>
                ))}
              </div>
            )}
            <div className="text-xs text-gray-400 mb-3">{cls.courses?.length || 0} khóa học</div>
            <div className="flex gap-2" onClick={e => e.stopPropagation()}>
              <button onClick={() => openEdit(cls)} className="btn-secondary flex-1 text-sm flex items-center justify-center gap-1">
                <FiEdit2 /> Sửa
              </button>
              <button onClick={() => handleDelete(cls._id)} className="btn-danger text-sm px-3"><FiTrash2 /></button>
            </div>
          </div>
        ))}
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center p-6 border-b sticky top-0 bg-white">
              <h2 className="font-bold text-lg">{editId ? 'Chỉnh sửa' : 'Tạo'} lớp học</h2>
              <button onClick={() => setModal(false)}><FiX /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tên lớp *</label>
                <input className="input-field" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
              </div>
              <ClassBirthYearField value={form.birthYear} onChange={birthYear => setForm(previous => ({ ...previous, birthYear }))} />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mô tả</label>
                <textarea className="input-field" rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ngày bắt đầu</label>
                  <input type="date" className="input-field" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ngày kết thúc</label>
                  <input type="date" className="input-field" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Số học sinh tối đa</label>
                <input type="number" className="input-field" value={form.maxStudents} onChange={e => setForm({ ...form, maxStudents: Number(e.target.value) })} min={1} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Học phí / buổi (VNĐ)</label>
                <input type="number" className="input-field" value={form.feePerSession} onChange={e => setForm({ ...form, feePerSession: Number(e.target.value) })} min={0} />
              </div>

              {/* Courses */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Khóa học trong lớp</label>
                <div className="grid grid-cols-2 gap-2 max-h-32 overflow-y-auto">
                  {courses.map(c => (
                    <label key={c._id} className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer text-sm ${form.courses.includes(c._id) ? 'bg-blue-50 border-blue-300' : 'border-gray-200'}`}>
                      <input type="checkbox" checked={form.courses.includes(c._id)} onChange={() => toggleCourse(c._id)} />
                      <span className="truncate">{c.title}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Schedules */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Lịch học</label>
                {form.schedules.map((s, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm bg-blue-50 rounded-lg px-3 py-2 mb-2">
                    <span className="flex-1">{days[s.dayOfWeek]}: {s.startTime} - {s.endTime} {s.room && `(${s.room})`}</span>
                    <button type="button" onClick={() => removeSch(i)} className="text-red-500"><FiX /></button>
                  </div>
                ))}
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <select className="input-field text-sm" value={addSchedule.dayOfWeek} onChange={e => setAddSchedule({ ...addSchedule, dayOfWeek: Number(e.target.value) })}>
                    {days.map((d, i) => <option key={i} value={i}>{d}</option>)}
                  </select>
                  <input className="input-field text-sm" type="time" value={addSchedule.startTime} onChange={e => setAddSchedule({ ...addSchedule, startTime: e.target.value })} placeholder="Giờ bắt đầu" />
                  <input className="input-field text-sm" type="time" value={addSchedule.endTime} onChange={e => setAddSchedule({ ...addSchedule, endTime: e.target.value })} placeholder="Giờ kết thúc" />
                  <input className="input-field text-sm" value={addSchedule.room} onChange={e => setAddSchedule({ ...addSchedule, room: e.target.value })} placeholder="Phòng học" />
                </div>
                <button type="button" onClick={addSch} className="btn-secondary text-sm mt-2 w-full">+ Thêm lịch</button>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form.isActive} onChange={e => setForm({ ...form, isActive: e.target.checked })} className="w-4 h-4" />
                <span className="text-sm font-medium text-gray-700">Đang hoạt động</span>
              </label>

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setModal(false)} className="btn-secondary flex-1">Hủy</button>
                <button type="submit" disabled={loading} className="btn-primary flex-1">{loading ? 'Đang lưu...' : 'Lưu'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
