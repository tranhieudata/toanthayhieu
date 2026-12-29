import { Outlet, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { FiHome, FiUsers, FiCalendar, FiLogOut, FiMenu, FiCheckSquare, FiFile, FiDollarSign, FiSettings, FiTrendingUp, FiClipboard, FiBookOpen, FiBox, FiZap, FiChevronsLeft, FiChevronsRight, FiX, FiUser, FiMessageCircle, FiEdit3, FiLayers } from 'react-icons/fi';
import { useEffect, useRef, useState } from 'react';
import '../../styles/admin-hub.css';
import { NotificationBell } from '../../components/CommunityWidgets';
import { FriendRequestNotice } from '../../components/CommunityFriends';
import { useCommunity } from '../../context/CommunityContext';
import { ThemeToggle } from '../../components/ThemeControls';

const groups = [
  ['Không gian làm việc', [
    ['/admin', FiHome, 'Tổng quan'],
    ['/admin/assistant', FiZap, 'Trợ lý AI'],
  ]],
  ['Giảng dạy', [
    ['/admin/classes', FiLayers, 'Lớp học'],
    ['/admin/teaching-sessions', FiCalendar, 'Buổi dạy'],
    ['/admin/content', FiBookOpen, 'Quản lý nội dung'],
    ['/admin/homeworks', FiFile, 'Bài tập'],
    ['/admin/exams', FiClipboard, 'Đề kiểm tra'],
    ['/admin/exam-grading', FiCheckSquare, 'Chấm đề kiểm tra'],
    ['/admin/mo-phong', FiBox, 'Mô phỏng'],
  ]],
  ['Học sinh', [
    ['/admin/students', FiUsers, 'Học sinh'],
    ['/admin/enrollments', FiCheckSquare, 'Đơn xét duyệt'],
    ['/admin/community', FiUsers, 'Cộng đồng & thử thách'],
    ['/community?tab=friends', FiMessageCircle, 'Bạn bè & trò chuyện'],
    ['/bai-viet?manage=true', FiEdit3, 'Bài viết & SEO'],
  ]],
  ['Tài chính', [
    ['/admin/tuition', FiDollarSign, 'Tính học phí'],
    ['/admin/revenue', FiTrendingUp, 'Sổ doanh thu'],
  ]],
  ['Hệ thống', [
    ['/admin/settings', FiSettings, 'Cài đặt'],
    ['/account', FiUser, 'Cài đặt tài khoản'],
  ]],
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { friendships } = useCommunity();
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [compact, setCompact] = useState(() => {
    try { return localStorage.getItem('admin-compact') === 'yes'; } catch { return false; }
  });
  const menu = useRef(null);
  const close = useRef(null);
  const main = useRef(null);
  const isContentManager = pathname === '/admin/content';
  const activePath = pathname.startsWith('/admin/lessons') ? '/admin/content' : pathname;
  const current = groups.flatMap(([, links]) => links).find(([path]) =>
    path === activePath || (path !== '/admin' && activePath.startsWith(path + '/')));

  useEffect(() => { main.current?.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    if (!sidebarOpen) return;
    close.current?.focus();
    const escape = event => { if (event.key === 'Escape') setSidebarOpen(false); };
    const desktop = window.matchMedia('(min-width: 1024px)');
    const reset = () => setSidebarOpen(false);
    desktop.addEventListener('change', reset);
    window.addEventListener('keydown', escape);
    return () => {
      desktop.removeEventListener('change', reset);
      window.removeEventListener('keydown', escape);
      if (!desktop.matches) menu.current?.focus();
    };
  }, [sidebarOpen]);

  function toggleCompact() {
    setCompact(!compact);
    try { localStorage.setItem('admin-compact', compact ? 'no' : 'yes'); } catch { /* Optional preference */ }
  }

  return <div className={'admin-layout admin-hub' + (compact ? ' is-compact' : '')}>
    <aside id="admin-menu" className={'admin-sidebar' + (sidebarOpen ? ' is-open' : '')}>
      <div className="admin-brand">
        <Link to="/" aria-label="Toán Thầy Hiếu"><FiBookOpen/><span>Toán Thầy Hiếu</span></Link>
        <button ref={close} className="admin-mobile-button" onClick={() => setSidebarOpen(false)} aria-label="Đóng menu"><FiX/></button>
      </div>
      <nav aria-label="Điều hướng quản trị">
        {groups.map(([group, links]) => <section key={group} aria-label={group}>
          <h2>{group}</h2>
          {links.map(([path, Icon, label]) => <Link key={path} to={path} title={label} aria-label={label}
            aria-current={current?.[0] === path ? 'page' : undefined}
            onClick={() => setSidebarOpen(false)}><Icon/><span>{label}</span></Link>)}
        </section>)}
      </nav>
      <button className="admin-exit" title="Đăng xuất" aria-label="Đăng xuất" onClick={logout}><FiLogOut/><span>Đăng xuất</span></button>
    </aside>
    {sidebarOpen && <div className="admin-shade" onClick={() => setSidebarOpen(false)} />}
    <div className="admin-window" inert={sidebarOpen ? '' : undefined}>
      <header className="admin-bar">
        <button className="admin-desktop-button" onClick={toggleCompact} aria-controls="admin-menu"
          aria-expanded={!compact} aria-label={compact ? 'Mở rộng menu' : 'Thu gọn menu'}>
          {compact ? <FiChevronsRight/> : <FiChevronsLeft/>}
        </button>
        <button ref={menu} className="admin-mobile-button" onClick={() => setSidebarOpen(true)}
          aria-controls="admin-menu" aria-expanded={sidebarOpen} aria-label="Mở menu"><FiMenu/></button>
        <div className="admin-path"><span>Quản trị</span><b>{current?.[2]}</b></div>
        <div className="admin-actions">
          <ThemeToggle/>
          <Link to="/community?tab=friends" className="admin-friends" aria-label={'Bạn bè, ' + friendships.incoming.length + ' lời mời'}>
            <FiUsers/>{friendships.incoming.length > 0 && <span>{friendships.incoming.length}</span>}
          </Link>
          <NotificationBell/>
          <Link to="/account" className="admin-account" aria-label="Cài đặt tài khoản">
            <b>{user?.name?.trim().charAt(0).toUpperCase()}</b><span>{user?.name}</span>
          </Link>
        </div>
      </header>
      <main ref={main} className={isContentManager ? 'admin-content-workspace' : 'admin-page'}>
        <FriendRequestNotice/>
        <Outlet/>
      </main>
    </div>
  </div>;
}
