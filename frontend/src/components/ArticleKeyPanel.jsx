import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api/axios';

export default function ArticleKeyPanel() {
  const [key, setKey] = useState(null);
  const [allow, setAllow] = useState(false);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    api.get('/articles/dot/key', { signal: controller.signal }).then(({data}) => {
      setKey(data);
      setAllow(Boolean(data.canPublish));
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [retry]);

  async function changeKey(revoke) {
    if (busy || !key) return;
    if (key.active && !window.confirm(revoke ? 'Thu hồi khóa? Dot sẽ không thể đăng thêm bài.' : 'Tạo khóa mới sẽ vô hiệu hóa khóa đang dùng. Tiếp tục?')) return;
    setBusy(true);
    try {
      const { data } = revoke ? await api.delete('/articles/dot/key') : await api.post('/articles/dot/key', { canPublish: allow });
      setToken(data?.token || '');
      setKey(revoke ? { active: false } : { active: true, canPublish: data.canPublish, expiresAt: data.expiresAt });
      if (revoke) setAllow(false);
      toast.success(revoke ? 'Đã thu hồi khóa' : 'Đã tạo khóa cho Dot');
    } catch (e) { toast.error(e.response?.data?.message || 'Không cập nhật được khóa'); }
    finally { setBusy(false); }
  }

  return <details className="article-panel mb-5" onToggle={e => { if (!e.currentTarget.open) setToken(''); }}>
    <summary className="cursor-pointer font-semibold">API cho Dot</summary>
    <div className="mt-4 space-y-3 text-sm">
      <p>Dot chỉ có thể tạo bài mới. Mỗi quản trị viên có một khóa, hiệu lực 90 ngày.</p>
      <p>Trang nhập bài <Link className="text-blue-600 underline" to="/dot/articles" target="_blank" rel="noopener noreferrer">{window.location.origin}/dot/articles</Link></p>
      <p className="break-all">API <code>POST {new URL(api.defaults.baseURL + '/articles/dot', window.location.origin).href}</code></p>
      {failed ? <button className="btn-secondary" onClick={() => setRetry(n => n+1)}>Thử tải lại trạng thái khóa</button> : !key ? <p>Đang tải…</p> : <>
        <p>{key.active ? 'Khóa hiện tại ' + (key.canPublish ? 'được xuất bản' : 'chỉ lưu nháp') + ', hết hạn ' + new Date(key.expiresAt).toLocaleDateString('vi-VN') + '.' : 'Chưa có khóa đang hoạt động.'}</p>
        <label className="flex items-center gap-2"><input type="checkbox" disabled={busy} checked={allow} onChange={e => setAllow(e.target.checked)}/>Cho phép khóa mới xuất bản công khai</label>
        <div className="flex flex-wrap gap-3">
          <button className="btn-primary" disabled={busy} onClick={() => changeKey(false)}>{key.active ? 'Thay khóa' : 'Tạo khóa'}</button>
          {key.active && <button className="btn-danger" disabled={busy} onClick={() => changeKey(true)}>Thu hồi khóa</button>}
        </div>
        {token && <div className="space-y-2" role="status">
          <p>Chỉ hiện một lần. Lưu khóa trong trình quản lý mật khẩu trước khi đóng mục này. Không gửi khóa qua chat.</p>
          <button className="btn-secondary" onClick={async () => {
            try { await navigator.clipboard.writeText(token); toast.success('Đã sao chép khóa'); }
            catch { toast.error('Hãy chọn và sao chép khóa trong ô bên dưới.'); }
          }}>Sao chép khóa</button>
          <input className="input-field" aria-label="Khóa mới" type="password" readOnly value={token} onFocus={e => e.target.select()}/>
          <button className="underline" onClick={() => setToken('')}>Đã lưu, ẩn khóa</button>
        </div>}
      </>}
    </div>
  </details>;
}
