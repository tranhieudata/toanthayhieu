import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FiArrowRight, FiEdit3, FiPlus, FiSearch, FiShare2, FiClock } from 'react-icons/fi';
import toast from 'react-hot-toast';
import Navbar from '../components/Navbar';
import ArticleKeyPanel from '../components/ArticleKeyPanel';
import { useAuth } from '../context/AuthContext';
import api, { getUploadUrl } from '../api/axios';
import '../styles/articles.css';

export const articleCategories = ['SEO web', 'Bài toán & lời giải', 'Kiến thức', 'Chia sẻ', 'Khác'];
export const articleDate = value => value ? new Date(value).toLocaleDateString('vi-VN') : '';
const path = '/bai-viet';

function Cover({ article, eager }) {
  const [broken, setBroken] = useState(false);
  const variant = [...article.slug].reduce((n,c) => n + c.charCodeAt(0),0) % 4;
  return <div className={'journal-cover art-' + variant} aria-hidden="true">
    {article.coverImage && !broken ? <img alt="" loading={eager ? 'eager' : 'lazy'}
      referrerPolicy="no-referrer" src={getUploadUrl(article.coverImage)} onError={() => setBroken(true)}/> :
      <svg viewBox="0 0 480 270" fill="none">
        <circle cx="337" cy="91" r="72" fill="currentColor" opacity=".16"/>
        <circle cx="105" cy="195" r="20" fill="#ffbb47"/>
        <g stroke="currentColor" strokeWidth="1.6">
          {variant === 0 && Array.from({length:24}, (_,i) => <ellipse key={i} cx="249" cy="136" rx="157" ry="63" transform={'rotate('+(i*6-70)+' 249 136)'}/>)}
          {variant === 1 && Array.from({length:16}, (_,i) => <path key={i} d={'M-10 '+(125+i*6)+' Q120 '+(-130+i*14)+' 240 135 T500 '+(70+i*8)}/>)}
          {variant === 2 && Array.from({length:19}, (_,i) => <path key={i} d="M240 20 388 217 88 217Z" transform={'rotate('+(i*4)+' 240 151)'}/>)}
          {variant === 3 && Array.from({length:21}, (_,i) => <ellipse key={i} cx={135+i*10} cy={156-i*2} rx="80" ry="110" transform="rotate(22 240 135)"/>)}
        </g>
        <path d="M54 76h28m-14-14v28M407 204h26m-13-13v26" stroke="currentColor" strokeWidth="3"/>
      </svg>}
  </div>;
}

function Story({ article, admin, compact = false, eager = false }) {
  const url = path + '/' + article.slug;
  async function share() {
    const href = window.location.origin + url;
    try {
      if (navigator.share) await navigator.share({ title: article.title, url: href });
      else { await navigator.clipboard.writeText(href); toast.success('Đã sao chép liên kết'); }
    } catch (e) { if (e.name !== 'AbortError') toast.error('Không thể chia sẻ liên kết.'); }
  }
  return <article className={compact ? 'journal-story compact-story' : 'journal-story'}>
    <Link to={url} tabIndex={-1} aria-hidden="true"><Cover article={article} eager={eager}/></Link>
    <div>
      <div className="journal-meta">
        <span>{article.category}</span>
        {article.status === 'draft' && <b>Bản nháp</b>}
        <time><FiClock/>{articleDate(article.publishedAt || article.createdAt)}</time>
      </div>
      <h3><Link to={url}>{article.title}</Link></h3>
      {!compact && <>
        {article.excerpt && <p>{article.excerpt}</p>}
        <footer>
          <Link to={url}>Đọc bài <FiArrowRight/></Link>
          {admin && <Link aria-label={'Sửa ' + article.title} to={url + '/edit'}><FiEdit3/> Sửa</Link>}
          {article.status === 'published' && <button type="button" aria-label={'Chia sẻ ' + article.title} onClick={share}><FiShare2/></button>}
        </footer>
      </>}
    </div>
  </article>;
}

function pagination(page, pages) {
  return [...new Set([1,page-1,page,page+1,pages])].filter(n => n >= 1 && n <= pages).sort((a,b) => a-b);
}

export default function ArticlesPage() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const manage = isAdmin && params.get('manage') === 'true';
  const page = Math.max(1, parseInt(params.get('page'),10) || 1);
  const category = params.get('category') || '';
  const q = params.get('q')?.trim() || '';
  const overview = !manage && !category && !q && !params.has('page');
  const [search, setSearch] = useState(q);
  useEffect(() => { setSearch(q); }, [q]);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError('');
    const request = overview ? { overview: 1 } : { category, q, page, manage };
    api.get('/articles', { params:request, signal:controller.signal }).then(({data}) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(e => { if (!controller.signal.aborted) setError(e.response?.data?.message || 'Không tải được bài viết.'); });
    return () => controller.abort();
  }, [overview, category, q, page, manage, retry]);

  function href(changes) {
    const next = new URLSearchParams(params);
    next.delete('page');
    for (const [key,value] of Object.entries(changes)) {
      if (value) next.set(key, String(value));
      else next.delete(key);
    }
    return path + (next.size ? '?' + next : '');
  }
  const heading = q ? 'Kết quả cho “' + q + '”' : category || (manage ? 'Quản lý bài viết' : 'Bài viết mới nhất');
  useEffect(() => {
    const previous = document.title;
    const description = document.head.querySelector('meta[name="description"]');
    const priorDescription = description?.content;
    if (description) description.content = (category || 'Bài viết Toán học') + ' cùng Thầy Hiếu. Đọc kiến thức, phương pháp giải và lời giải chi tiết cho các bài toán.';

    document.title = (overview ? 'Bài viết và lời giải Toán' : heading) + (page > 1 ? ' – Trang ' + page : '') + ' | Toán Thầy Hiếu';
    const tag = document.createElement(manage || q ? 'meta' : 'link');
    if (manage || q) { tag.name = 'robots'; tag.content = 'noindex,follow'; }
    else {
      tag.rel = 'canonical';
      const url = new URL(path, window.location.origin);
      if (category) url.searchParams.set('category', category);
      if (page > 1 || (!overview && !category)) url.searchParams.set('page', String(page));
      tag.href = url.href;
    }
    document.head.appendChild(tag);
    return () => { tag.remove(); document.title = previous; if (description) description.content = priorDescription; };
  }, [overview, heading, page, manage, q, params]);

  const sections = overview ? result?.sections || [] : result?.articles?.length ? [{ category: heading, ...result }] : [];
  const stories = sections.flatMap(section => section.articles);
  const tabs = [...new Set([...articleCategories, ...stories.map(a => a.category), category].filter(Boolean))];
  return <div className="journal-page"><Navbar/><main className="articles-shell journal">
    <nav className="journal-trail" aria-label="Đường dẫn"><Link to="/">Trang chủ</Link> / <Link to={path}>Bài viết</Link></nav>
    <header className="journal-head">
      <h1>Bài viết</h1>
      <form key={q} className="journal-search" onSubmit={e => { e.preventDefault(); navigate(href({ q:search.trim() })); }}>
        <input type="search" aria-label="Tìm bài viết" placeholder="Tìm bài viết, lời giải…" value={search} onChange={e => setSearch(e.target.value)}/>
        <button aria-label="Tìm kiếm"><FiSearch/></button>
      </form>
      {isAdmin && <><Link className="btn-secondary" to={href({manage:manage ? '' : 'true'})}>{manage ? 'Xem trang công khai' : 'Quản lý & bản nháp'}</Link>
        <Link className="btn-primary articles-action" to={path + '/write'}><FiPlus/>Viết bài mới</Link></>}
    </header>
    <nav className="journal-tabs" aria-label="Chuyên mục">
      {['', ...tabs].map(name => <Link key={name} aria-current={name === category ? 'page' : undefined} to={href({category:name, q:''})}>{name || 'Tất cả'}</Link>)}
    </nav>
    {isAdmin && <ArticleKeyPanel/>}
    {q && <Link className="articles-back" to={href({q:''})}>Bỏ tìm kiếm</Link>}
    {error ? <p role="alert" className="articles-empty">{error} <button className="btn-secondary" onClick={() => setRetry(n => n+1)}>Thử lại</button></p>
      : !result ? <p role="status" className="articles-empty">Đang tải bài viết…</p>
      : !sections.length ? <div className="articles-empty"><h2>Chưa có bài viết phù hợp</h2><Link to={path}>Xem tất cả bài viết</Link></div>
      : sections.map((section,i) => {
        const suggestions = overview ? stories.filter(a => a.category !== section.category).slice(0,3)
          : manage ? [] : section.articles.slice(2,5);
        const main = overview || manage ? section.articles : [...section.articles.slice(0,2), ...section.articles.slice(5)];
        return <section key={section.category} className="journal-section">
          <div className="journal-label"><h2>{section.category}</h2>
            {overview && <Link to={href({category:section.category})}>Xem tất cả ({section.total}) <FiArrowRight/></Link>}
          </div>
          <div className={'journal-columns' + (suggestions.length ? '' : ' no-side')}>
            <div className="journal-stories">
              {main.map((article,j) => <Story article={article} admin={isAdmin} key={article._id} eager={i === 0 && j === 0}/>)}
            </div>
            {!!suggestions.length && <aside><h2>{overview ? 'Có thể bạn quan tâm' : 'Đọc thêm'}</h2>
              {suggestions.map(article => <Story key={article._id} article={article} compact admin={isAdmin}/>)}
            </aside>}
          </div>
        </section>;
      })}
    {overview && sections.length > 0 && <Link className="journal-all" to={href({page:1})}>Tất cả bài viết theo ngày <FiArrowRight/></Link>}
    {!overview && result?.pages > 1 && <nav className="articles-pagination" aria-label="Phân trang bài viết">
      {pagination(page,result.pages).map((n,i,items) => <span key={n}>
        {n-items[i-1] > 1 && '… '}<Link aria-current={page===n?'page':undefined} to={href({page:n})}>{n}</Link>
      </span>)}
    </nav>}
  </main></div>;
}
