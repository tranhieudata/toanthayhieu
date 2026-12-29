import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import ArticleContent from '../components/ArticleContent';
import { articleCategories } from './ArticlesPage';
import '../styles/articles.css';

const empty = { title: '', category: 'Kiến thức', content: '', slug: '', excerpt: '', seoTitle: '', seoDescription: '' };

export default function DotArticlesPage() {
  const secret = useRef('');
  const [access, setAccess] = useState(null);
  const [form, setForm] = useState(empty);
  const [preview, setPreview] = useState(null);
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send(action, body) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/articles/dot' + action, body, { headers: { Authorization: 'Bearer ' + secret.current } });
      if (action === '/verify') setAccess(data);
      else if (action === '/preview') setPreview(data);
      else setCreated(data);
    } catch (e) {
      if (e.response?.status === 401) { secret.current = ''; setAccess(null); setPreview(null); }
      setError(e.response?.data?.message || 'Không nhận được phản hồi. Kiểm tra danh sách bài trước khi gửi lại.');
    } finally { setBusy(false); }
  }
  function field(key, label, max, rows) {
    const props = { name:key, className:'input-field mt-1', maxLength:max, value:form[key],
      required:key === 'title' || key === 'content', onChange:e => setForm({ ...form, [key]:e.target.value }) };
    return <label className="block text-sm font-medium">{label}{rows ? <textarea rows={rows} {...props}/> : <input {...props}/>}</label>;
  }
  return <main className="articles-shell max-w-3xl">
    <div className="articles-heading"><div><p className="articles-eyebrow">TOÁN THẦY HIẾU</p><h1>Đăng bài với Dot</h1></div>
      {access && <button disabled={busy} className="btn-secondary" onClick={() => { secret.current = ''; setAccess(null); setPreview(null); setCreated(null); setForm(empty); setError(''); }}>Ngắt kết nối</button>}
    </div>
    {error && <p role="alert" className="mb-4 text-red-600">{error}</p>}
    {!access ? <form className="article-panel space-y-4" onSubmit={e => {
      e.preventDefault();
      secret.current = e.currentTarget.elements.token.value.trim();
      e.currentTarget.reset();
      send('/verify', {});
    }}>
      <label className="block">Khóa đăng bài<input name="token" type="password" autoComplete="off" className="input-field mt-2" required /></label>
      <p className="article-hint">Quản trị viên nhập khóa trực tiếp. Kết nối chỉ giữ trong tab này đến khi tải lại trang.</p>
      <button className="btn-primary" disabled={busy}>Kết nối</button>
    </form> : created ? <section className="article-panel space-y-4" role="status">
      <h2 className="text-xl font-bold">{created.status === 'published' ? 'Đã xuất bản' : 'Đã lưu nháp'} · {created.title}</h2>
      {created.status === 'published' ? <Link className="block text-blue-600 underline" to={'/new/'+created.slug}>{window.location.origin}/new/{created.slug}</Link> : <p>Quản trị viên có thể duyệt bản nháp trong mục Bài viết.</p>}
      <button className="btn-primary" onClick={() => { setForm(empty); setCreated(null); setPreview(null); }}>Viết bài tiếp theo</button>
    </section> : preview ? <section className="article-panel space-y-5">
      <div className="article-seo-preview"><b>{preview.seoTitle} | Toán Thầy Hiếu</b><p>/new/{preview.slug}</p><p>{preview.seoDescription}</p></div>
      <h2 className="text-2xl font-bold">{preview.title}</h2>
      <p>{preview.excerpt}</p><ArticleContent content={preview.content}/>
      <div className="flex flex-wrap gap-3">
        <button className="btn-secondary" disabled={busy} onClick={() => { setPreview(null); setError(''); }}>Chỉnh sửa</button>
        <button className="btn-secondary" disabled={busy} onClick={() => send('', { ...form, status:'draft' })}>Lưu nháp</button>
        {access.canPublish && <button className="btn-primary" disabled={busy} onClick={() => send('', { ...form, status:'published' })}>Xuất bản công khai</button>}
      </div>
    </section> : <form onSubmit={e => { e.preventDefault(); send('/preview', form); }}>
      <fieldset disabled={busy} className="article-panel space-y-4">
        <p>{access.canPublish ? 'Có thể lưu nháp hoặc xuất bản.' : 'Khóa chỉ cho phép lưu nháp.'}</p>
        {field('title','Tiêu đề bài viết',200)}
        <label className="block text-sm font-medium">Chuyên mục<select className="input-field mt-1" value={form.category} onChange={e => setForm({...form, category:e.target.value})}>{articleCategories.map(c => <option key={c}>{c}</option>)}</select></label>
        {field('content','Nội dung',100000,14)}
        <p className="article-hint">Dùng ## và ### cho các mục, - cho danh sách, **chữ đậm**, [tên](https://...) và $x^2$ cho công thức. Không nhập HTML.</p>
        <h2 className="font-semibold">Thông tin SEO · tự điền nếu bỏ trống</h2>
        {field('slug','Đường dẫn',200)}
        {field('excerpt','Tóm tắt',500,3)}
        {field('seoTitle','Tiêu đề SEO',200)}
        {field('seoDescription','Mô tả SEO',500,3)}
        <button className="btn-primary">Xem trước</button>
      </fieldset>
    </form>}
  </main>;
}
