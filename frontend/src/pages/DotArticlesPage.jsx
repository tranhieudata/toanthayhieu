import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { getUploadUrl } from '../api/axios';
import ArticleContent from '../components/ArticleContent';
import { articleCategories } from './ArticlesPage';
import '../styles/articles.css';

const emptyImage = { alt:'', caption:'', url:'' };
const empty = { coverImage: '', title: '', category: 'Kiến thức', content: '', slug: '', excerpt: '', seoTitle: '', seoDescription: '' };

export default function DotArticlesPage() {
  const secret = useRef('');
  const editor = useRef(null);
  const [image, setImage] = useState(emptyImage);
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
      if (action === '/images') return data.url;
      if (action === '/verify') setAccess(data);
      else if (action === '/preview') setPreview(data);
      else setCreated(data);
    } catch (e) {
      if (e.response?.status === 401) { secret.current = ''; setAccess(null); setPreview(null); }
      setError(e.response?.data?.message || 'Không nhận được phản hồi. Kiểm tra danh sách bài trước khi gửi lại.');
    } finally { setBusy(false); }
  }
  async function insertImage(file) {
    if (busy) return;
    const position = editor.current.selectionEnd;
    let url = image.url.trim();
    if (file) {
      const body = new FormData();
      body.append('file', file);
      url = await send('/images', body);
      if (!url) return;
    }
    if (!/^(https:\/\/|\/uploads\/)[^\s"'<>\\]+$/.test(url)) {
      setError('Dùng liên kết ảnh HTTPS hoặc đường dẫn /uploads/.');
      return;
    }
    const alt = image.alt.trim().replace(/\]/g, ')');
    const caption = image.caption.trim().replace(/"/g, '”');
    const block = '![' + alt + '](' + url + (caption ? ' "' + caption + '"' : '') + ')\n';
    const before = form.content.slice(0, position);
    const prefix = before && !before.endsWith('\n') ? before + '\n' : before;
    const content = prefix + block + form.content.slice(position);
    if (content.length > 100000) {
      setImage({ ...image, url });
      setError('Nội dung quá dài. Rút gọn bài rồi chèn lại bằng đường dẫn ảnh.');
      return;
    }
    setError('');
    setForm({ ...form, content });
    setImage(emptyImage);
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(prefix.length + block.length, prefix.length + block.length);
    });
  }
  function field(key, label, max, rows) {
    const props = { name:key, className:'input-field mt-1', maxLength:max, value:form[key],
      required:key === 'title' || key === 'content', onChange:e => setForm({ ...form, [key]:e.target.value }) };
    return <label className="block text-sm font-medium">{label}{rows ? <textarea ref={key === 'content' ? editor : null} rows={rows} {...props}/> : <input {...props}/>}</label>;
  }
  return <main className="articles-shell max-w-3xl">
    <div className="articles-heading"><div><p className="articles-eyebrow">TOÁN THẦY HIẾU</p><h1>Đăng bài với Dot</h1></div>
      {access && <button disabled={busy} className="btn-secondary" onClick={() => { secret.current = ''; setAccess(null); setPreview(null); setCreated(null); setImage(emptyImage); setForm(empty); setError(''); }}>Ngắt kết nối</button>}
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
      {created.status === 'published' ? <Link className="block text-blue-600 underline" to={'/bai-viet/'+created.slug}>{window.location.origin}/bai-viet/{created.slug}</Link> : <p>Quản trị viên có thể duyệt bản nháp trong mục Bài viết.</p>}
      <button className="btn-primary" onClick={() => { setImage(emptyImage); setForm(empty); setCreated(null); setPreview(null); }}>Viết bài tiếp theo</button>
    </section> : preview ? <section className="article-panel space-y-5">
      <div className="article-seo-preview"><b>{preview.seoTitle} | Toán Thầy Hiếu</b><p>/bai-viet/{preview.slug}</p><p>{preview.seoDescription}</p></div>
      <h2 className="text-2xl font-bold">{preview.title}</h2>
      {preview.coverImage && <img src={getUploadUrl(preview.coverImage)} alt="Ảnh bìa" referrerPolicy="no-referrer" className="w-full rounded-lg"/>}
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
        <details className="rounded-xl border p-4">
          <summary className="cursor-pointer font-semibold">Chèn ảnh vào nội dung</summary>
          <div className="mt-3 space-y-3 text-sm">
            <p>Đặt con trỏ trong bài, nhập mô tả rồi chọn tệp hoặc chèn từ URL. Mỗi ảnh nằm trên một dòng riêng.</p>
            <label className="block">Mô tả ảnh (alt)<input className="input-field" maxLength={300} value={image.alt} onChange={e => setImage({...image,alt:e.target.value})}/></label>
            <label className="block">Chú thích dưới ảnh<input className="input-field" maxLength={500} value={image.caption} onChange={e => setImage({...image,caption:e.target.value})}/></label>
            <label className="block">URL ảnh<input className="input-field" placeholder="https://..." value={image.url} maxLength={2048} onChange={e => setImage({...image,url:e.target.value})}/></label>
            <button type="button" className="btn-secondary" disabled={!image.url.trim()} onClick={() => insertImage()}>Chèn từ URL</button>
            <p>Ảnh tải lên có thể xem bằng liên kết ngay cả khi bài chưa đăng. Tối đa 5 MB mỗi ảnh.</p>
            <label className="block">Tải ảnh và chèn ngay
              <input className="mt-2 block w-full" type="file" accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) insertImage(file); }}/>
            </label>
          </div>
        </details>
        <p className="article-hint">Dùng ## và ### cho các mục, - cho danh sách, **chữ đậm**, [tên](https://...) và $x^2$ cho công thức. Không nhập HTML.</p>
        <h2 className="font-semibold">Thông tin SEO · tự điền nếu bỏ trống</h2>
        {field('coverImage','URL ảnh bìa HTTPS (tùy chọn)',2048)}
        {field('slug','Đường dẫn',200)}
        {field('excerpt','Tóm tắt',500,3)}
        {field('seoTitle','Tiêu đề SEO',200)}
        {field('seoDescription','Mô tả SEO',500,3)}
        <button className="btn-primary">Xem trước</button>
      </fieldset>
    </form>}
  </main>;
}
