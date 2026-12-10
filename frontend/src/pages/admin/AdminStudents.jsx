import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import StudentEnergyEditor from '../../components/StudentEnergyEditor';
import StudentJoinDateEditor from '../../components/StudentJoinDateEditor';
import { parseDiscountValue } from '../../utils/tuitionDiscount';
import { FiSearch, FiTrash2, FiPlus, FiX, FiCopy, FiUser, FiEdit2, FiRefreshCw } from 'react-icons/fi';

const DEFAULT_PASSWORD = 'toanthayhieu@123';
const EMPTY_DISCOUNT = { discountType: 'fixed', discountValue: '' };
const discountNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 20 });
const formatDay = day => day ? day.split('-').reverse().join('/') : '—';

function sameDiscount(saved, submitted) {
  return saved?.discountType === submitted.discountType && saved?.discountValue === submitted.discountValue;
}

function TuitionDiscountInput({ discount, onChange }) {
  const isPercent = discount.discountType === 'percent';
  const isInvalid = parseDiscountValue(discount.discountType, discount.discountValue) === null;
  return (
    <fieldset>
      <legend className="block text-sm font-medium text-gray-700 mb-1">Giảm học phí mỗi buổi</legend>
      <div className="flex gap-2">
        <input
          type="text"
          inputMode={isPercent ? 'decimal' : 'numeric'}
          placeholder={isPercent ? 'Ví dụ 12,5' : 'Ví dụ 20.000'}
          aria-label="Mức giảm mỗi buổi"
          aria-invalid={isInvalid}
          className="min-w-0 flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={discount.discountValue}
          onChange={(e) => onChange({ ...discount, discountValue: e.target.value })}
        />
        <select
          aria-label="Đơn vị giảm học phí"
          className="bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={discount.discountType}
          onChange={(e) => onChange({ ...discount, discountType: e.target.value })}
        >
          <option value="fixed">Đồng (₫)</option>
          <option value="percent">Phần trăm (%)</option>
        </select>
      </div>
      {isInvalid ? (
        <p className="mt-1 text-xs text-red-600">{isPercent ? 'Nhập mức giảm từ 0 đến 100%.' : 'Nhập số đồng nguyên không âm.'}</p>
      ) : (
        <p className="mt-1 text-xs text-gray-500">Tự áp dụng khi lập bảng học phí mới. Nhập 0 để bỏ giảm.</p>
      )}
    </fieldset>
  );
}

function formatLastLogin(value) {
  if (!value) return 'Chưa login';
  return new Date(value).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function generateEmail(name) {
  const slug = name.toLowerCase()
    .replace(/[àáạảãâầấậẩẫăằắặẳẵ]/g, 'a')
    .replace(/[èéẹẻẽêềếệểễ]/g, 'e')
    .replace(/[ìíịỉĩ]/g, 'i')
    .replace(/[òóọỏõôồốộổỗơờớợởỡ]/g, 'o')
    .replace(/[ùúụủũưừứựửữ]/g, 'u')
    .replace(/[ỳýỵỷỹ]/g, 'y')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .replace(/\s+/g, '.');
  return slug ? `${slug}@toanthayhieu.com` : '';
}

export default function AdminStudents() {
  const [searchParams] = useSearchParams();
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [onlyAwaitingApproval, setOnlyAwaitingApproval] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  // Add student modal
  const [showAdd, setShowAdd] = useState(false);
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addDiscount, setAddDiscount] = useState(EMPTY_DISCOUNT);
  const [emailEdited, setEmailEdited] = useState(false);
  const [adding, setAdding] = useState(false);
  const [createdInfo, setCreatedInfo] = useState(null); // { email, defaultPassword }
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', tuitionDiscount: EMPTY_DISCOUNT });
  const [savingEdit, setSavingEdit] = useState(false);
  const [resetInfo, setResetInfo] = useState(null);
  const [energyStudent, setEnergyStudent] = useState(null);
  const [joinDateStudent, setJoinDateStudent] = useState(null);

  const load = (s = search, p = page) => {
    setLoading(true);
    const params = new URLSearchParams({ role: 'student', page: p, limit: 20, includeClassJoinDates: 'true' });
    if (s) params.set('search', s);
    if (onlyAwaitingApproval) params.set('awaitingApproval', 'true');
    api.get(`/users?${params}`).then(res => { setUsers(res.data.users); setTotal(res.data.total); }).catch(() => toast.error('Chưa tải được danh sách học sinh')).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [page, onlyAwaitingApproval]);

  const handleDelete = async (id) => {
    if (!confirm('Xóa học sinh này?')) return;
    try { await api.delete(`/users/${id}`); toast.success('Xóa thành công'); load(); }
    catch { toast.error('Xóa thất bại'); }
  };

  const openAddModal = () => {
    setAddName('');
    setAddEmail('');
    setAddDiscount(EMPTY_DISCOUNT);
    setEmailEdited(false);
    setCreatedInfo(null);
    setShowAdd(true);
  };

  const handleAddNameChange = (val) => {
    setAddName(val);
    if (!emailEdited) setAddEmail(generateEmail(val));
  };

  const handleAddStudent = async (e) => {
    e.preventDefault();
    if (!addName.trim()) return toast.error('Vui lòng nhập tên');
    const discountValue = parseDiscountValue(addDiscount.discountType, addDiscount.discountValue);
    if (discountValue === null) return toast.error('Mức giảm học phí chưa hợp lệ');
    const tuitionDiscount = { discountType: addDiscount.discountType, discountValue };
    setAdding(true);
    try {
      const { data } = await api.post('/users', {
        name: addName.trim(),
        email: addEmail.trim() || undefined,
        ...(discountValue > 0 ? { tuitionDiscount } : {}),
      });
      setCreatedInfo({ email: data.user.email, defaultPassword: data.defaultPassword });
      if (discountValue > 0 && !sameDiscount(data.user.tuitionDiscount, tuitionDiscount)) {
        toast.error('Đã tạo tài khoản nhưng máy chủ chưa lưu mức giảm học phí.');
      } else {
        toast.success(`Đã tạo học sinh: ${data.user.name}`);
      }
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi tạo học sinh');
    } finally {
      setAdding(false);
    }
  };

  const handleToggleActive = async (user) => {
    try {
      await api.put(`/users/${user._id}`, { isActive: !user.isActive });
      toast.success(user.awaitingApproval ? 'Đã duyệt tài khoản' : user.isActive ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản');
      if (onlyAwaitingApproval && users.length === 1 && page > 1) setPage(page - 1);
      else load();
    } catch { toast.error('Có lỗi xảy ra'); }
  };

  const openEditModal = (user) => {
    setEditingUser(user);
    setEditForm({
      name: user.name || '',
      email: user.email || '',
      tuitionDiscount: user.tuitionDiscount || EMPTY_DISCOUNT,
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editForm.name.trim()) return toast.error('Vui lòng nhập tên học sinh');
    if (!editForm.email.trim()) return toast.error('Vui lòng nhập email');

    const { discountType, discountValue: input } = editForm.tuitionDiscount;
    const discountValue = parseDiscountValue(discountType, input);
    if (discountValue === null) return toast.error('Mức giảm học phí chưa hợp lệ');
    const tuitionDiscount = { discountType, discountValue };
    const previousDiscount = editingUser.tuitionDiscount || { discountType: 'fixed', discountValue: 0 };
    const discountChanged = !sameDiscount(previousDiscount, tuitionDiscount);
    setSavingEdit(true);
    try {
      const name = editForm.name.trim();
      const email = editForm.email.trim();
      const { data: saved } = await api.put(`/users/${editingUser._id}`, {
        ...(name !== editingUser.name ? { name } : {}),
        ...(email !== editingUser.email ? { email } : {}),
        ...(discountChanged ? { tuitionDiscount } : {}),
      });
      if (discountChanged && !sameDiscount(saved.tuitionDiscount, tuitionDiscount)) {
        toast.error('Máy chủ chưa lưu mức giảm học phí.');
        return;
      }
      toast.success('Cập nhật học sinh thành công');
      setEditingUser(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Cập nhật thất bại');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleResetPassword = async (user) => {
    if (!confirm(`Reset mật khẩu của ${user.name} về mặc định?`)) return;
    try {
      const { data } = await api.post(`/users/${user._id}/reset-password`);
      setResetInfo({
        name: user.name,
        email: user.email,
        defaultPassword: data.defaultPassword,
      });
      toast.success('Đã reset mật khẩu');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Reset mật khẩu thất bại');
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Quản lý học sinh ({total})</h1>
        <button onClick={openAddModal} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
          <FiPlus /> Thêm học sinh
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            className="input-field pl-9"
            placeholder="Tìm theo tên, email hoặc số điện thoại..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') page === 1 ? load(search, 1) : setPage(1); }}
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={onlyAwaitingApproval} onChange={e => {
            setOnlyAwaitingApproval(e.target.checked);
            setPage(1);
          }} />
          Chỉ hiện tài khoản chờ duyệt
        </label>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              {['Học sinh', 'Email', 'Ngày tham gia', 'Ngày nhập học', 'Login gần nhất', 'Số lần', 'Năng lượng', 'Trạng thái', 'Thao tác'].map(h => (
                <th key={h} className="text-left px-4 py-3 font-medium text-gray-600">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading ? (
              <tr><td colSpan={9} className="text-center py-8 text-gray-400">Đang tải...</td></tr>
            ) : users.map(u => (
              <tr key={u._id} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    {u.avatar ? (
                      <img src={u.avatar} alt={u.name} className="w-8 h-8 rounded-full object-cover" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-medium">{u.name?.charAt(0).toUpperCase()}</div>
                    )}
                    <div>
                      <span className="font-medium text-gray-900">{u.name}</span>
                      {u.tuitionDiscount?.discountValue > 0 && (
                        <div className="text-xs text-gray-500">
                          Giảm {discountNumber.format(u.tuitionDiscount.discountValue)}{u.tuitionDiscount.discountType === 'percent' ? '%' : ' đ'}/buổi
                        </div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-gray-600">
                  {u.email}
                  {u.phone && <div className="text-xs text-gray-500">{u.phone}</div>}
                </td>
                <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{formatDay(u.participatedOn)}</td>
                <td className="px-4 py-3 text-gray-600">
                  {u.classJoinDates?.length ? (
                    <div className="flex items-center gap-2">
                      <ul className="space-y-1 text-xs">
                        {u.classJoinDates.slice(0, 2).map(group => <li key={group.classId}>{group.className} · {formatDay(group.joinedOn)}</li>)}
                        {u.classJoinDates.length > 2 && <li>+{u.classJoinDates.length - 2} lớp</li>}
                      </ul>
                      <button type="button" title="Sửa ngày nhập học" aria-label={`Sửa ngày nhập học của ${u.name}`}
                        onClick={() => setJoinDateStudent(u)} className="shrink-0 rounded p-2 text-blue-600 hover:bg-blue-50"><FiEdit2 /></button>
                    </div>
                  ) : <span className="text-xs text-gray-500">Chưa vào lớp</span>}
                </td>
                <td className="px-4 py-3 text-gray-600">{formatLastLogin(u.lastLoginAt)}</td>
                <td className="px-4 py-3 text-gray-600">{u.loginCount || 0}</td>
                <td className="px-4 py-3"><div className="flex items-center gap-2 whitespace-nowrap"><span className="font-semibold text-amber-700">{(u.energy ?? 0).toLocaleString('vi-VN')} ⚡</span><button type="button" className="rounded p-2 text-blue-600 hover:bg-blue-50" aria-label={`Điều chỉnh năng lượng của ${u.name}`} title="Điều chỉnh năng lượng" onClick={() => setEnergyStudent(u)}><FiEdit2 /></button></div></td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2 whitespace-nowrap">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${u.awaitingApproval ? 'bg-yellow-100 text-yellow-800' : u.isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                      {u.awaitingApproval ? 'Chờ duyệt' : u.isActive ? 'Hoạt động' : 'Bị khóa'}
                    </span>
                    <button type="button" onClick={() => handleToggleActive(u)} className="text-xs font-medium text-blue-600 hover:underline">
                      {u.awaitingApproval ? 'Duyệt' : u.isActive ? 'Khóa' : 'Mở khóa'}
                    </button>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <button onClick={() => openEditModal(u)} className="text-blue-600 hover:text-blue-800" title="Sửa thông tin">
                      <FiEdit2 />
                    </button>
                    <button onClick={() => handleResetPassword(u)} className="text-amber-600 hover:text-amber-800" title="Reset mật khẩu">
                      <FiRefreshCw />
                    </button>
                    <button onClick={() => handleDelete(u._id)} className="text-red-500 hover:text-red-700" title="Xóa">
                      <FiTrash2 />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > 20 && (
        <div className="flex justify-center gap-2 mt-4">
          <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="btn-secondary px-3 py-1 text-sm">Trước</button>
          <span className="px-3 py-1 text-sm text-gray-600">Trang {page}</span>
          <button onClick={() => setPage(p => p + 1)} disabled={page * 20 >= total} className="btn-secondary px-3 py-1 text-sm">Sau</button>
        </div>
      )}

      {energyStudent && <StudentEnergyEditor key={energyStudent._id} student={energyStudent} onClose={() => setEnergyStudent(null)} onSaved={({ userId, energy }) => setUsers(previous => previous.map(user => user._id === userId ? { ...user, energy } : user))} />}

      {joinDateStudent && <StudentJoinDateEditor student={joinDateStudent} preferredClassId={searchParams.get('classId')} onClose={() => setJoinDateStudent(null)}
        onSaved={({ studentId, classId, joinedOn }) => {
          setUsers(previous => previous.map(user => user._id === studentId ? {
            ...user, classJoinDates: user.classJoinDates.map(group => group.classId === classId ? { ...group, joinedOn } : group),
          } : user));
          setJoinDateStudent(null);
          toast.success('Đã lưu ngày nhập học');
        }} />}

      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setEditingUser(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b">
              <h2 className="font-semibold text-gray-800 flex items-center gap-2"><FiEdit2 /> Sửa thông tin học sinh</h2>
              <button onClick={() => setEditingUser(null)} className="text-gray-400 hover:text-gray-700"><FiX /></button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Họ và tên</label>
                <input
                  type="text"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={editForm.name}
                  onChange={(e) => setEditForm(f => ({ ...f, name: e.target.value }))}
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email đăng nhập</label>
                <input
                  type="email"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={editForm.email}
                  onChange={(e) => setEditForm(f => ({ ...f, email: e.target.value }))}
                />
              </div>
              <TuitionDiscountInput
                discount={editForm.tuitionDiscount}
                onChange={(tuitionDiscount) => setEditForm(f => ({ ...f, tuitionDiscount }))}
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setEditingUser(null)} className="text-sm text-gray-600 hover:text-gray-800 px-4 py-2">Hủy</button>
                <button type="submit" disabled={savingEdit} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm px-5 py-2 rounded-lg font-medium transition-colors">
                  <FiEdit2 /> {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setResetInfo(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b">
              <h2 className="font-semibold text-gray-800 flex items-center gap-2"><FiRefreshCw /> Đã reset mật khẩu</h2>
              <button onClick={() => setResetInfo(null)} className="text-gray-400 hover:text-gray-700"><FiX /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-sm space-y-2">
                <p className="font-semibold text-green-800">{resetInfo.name}</p>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-gray-600">Email:</span>
                  <span className="font-mono font-medium text-gray-900">{resetInfo.email}</span>
                  <button onClick={() => { navigator.clipboard.writeText(resetInfo.email); toast.success('Đã copy'); }} className="text-blue-500 hover:text-blue-700"><FiCopy /></button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-gray-600">Mật khẩu mới:</span>
                  <span className="font-mono font-medium text-gray-900">{resetInfo.defaultPassword}</span>
                  <button onClick={() => { navigator.clipboard.writeText(resetInfo.defaultPassword); toast.success('Đã copy'); }} className="text-blue-500 hover:text-blue-700"><FiCopy /></button>
                </div>
              </div>
              <p className="text-xs text-gray-500">Học sinh nên đổi mật khẩu sau khi đăng nhập lại.</p>
              <div className="flex justify-end">
                <button onClick={() => setResetInfo(null)} className="bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm px-4 py-2 rounded-lg">Đóng</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Student Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setShowAdd(false)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b">
              <h2 className="font-semibold text-gray-800 flex items-center gap-2"><FiUser /> Thêm học sinh mới</h2>
              <button onClick={() => setShowAdd(false)} className="text-gray-400 hover:text-gray-700"><FiX /></button>
            </div>

            <div className="p-5">
              {/* After creation — show credentials */}
              {createdInfo ? (
                <div className="space-y-4">
                  <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-sm space-y-2">
                    <p className="font-semibold text-green-800">Tạo tài khoản thành công!</p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-600">Email đăng nhập:</span>
                      <span className="font-mono font-medium text-gray-900">{createdInfo.email}</span>
                      <button onClick={() => { navigator.clipboard.writeText(createdInfo.email); toast.success('Đã copy'); }} className="text-blue-500 hover:text-blue-700"><FiCopy /></button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-600">Mật khẩu mặc định:</span>
                      <span className="font-mono font-medium text-gray-900">{createdInfo.defaultPassword}</span>
                      <button onClick={() => { navigator.clipboard.writeText(createdInfo.defaultPassword); toast.success('Đã copy'); }} className="text-blue-500 hover:text-blue-700"><FiCopy /></button>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">Học sinh có thể đổi mật khẩu hoặc liên kết tài khoản Google sau khi đăng nhập.</p>
                  <div className="flex gap-2 justify-end">
                    <button onClick={openAddModal} className="text-sm text-blue-600 hover:text-blue-800 underline">Thêm học sinh khác</button>
                    <button onClick={() => setShowAdd(false)} className="bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm px-4 py-2 rounded-lg">Đóng</button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAddStudent} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Họ và tên <span className="text-red-500">*</span></label>
                    <input
                      autoFocus
                      type="text"
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="VD: Nguyễn Văn An"
                      value={addName}
                      onChange={(e) => handleAddNameChange(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Email đăng nhập
                      <span className="ml-1 text-xs text-gray-400 font-normal">(tự sinh từ tên, có thể sửa)</span>
                    </label>
                    <input
                      type="email"
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="email@toanthayhieu.com"
                      value={addEmail}
                      onChange={(e) => { setAddEmail(e.target.value); setEmailEdited(true); }}
                    />
                  </div>
                  <TuitionDiscountInput discount={addDiscount} onChange={setAddDiscount} />
                  <div className="bg-yellow-50 border border-yellow-200 rounded-lg px-4 py-3 text-sm text-yellow-800">
                    Mật khẩu mặc định: <strong className="font-mono">{DEFAULT_PASSWORD}</strong>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={() => setShowAdd(false)} className="text-sm text-gray-600 hover:text-gray-800 px-4 py-2">Hủy</button>
                    <button type="submit" disabled={adding || !addName.trim()} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm px-5 py-2 rounded-lg font-medium transition-colors">
                      <FiPlus /> {adding ? 'Đang tạo...' : 'Tạo tài khoản'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
