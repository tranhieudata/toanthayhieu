import { FiChevronsLeft, FiChevronsRight, FiMenu, FiX } from 'react-icons/fi';
import '../styles/study-hub.css';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { FiBookOpen, FiBox, FiClipboard, FiHeart, FiHome, FiLayers, FiLock, FiLogOut, FiSettings, FiUser, FiUsers, FiChevronDown } from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ThemeToggle } from './ThemeControls';
import { useCommunity } from '../context/CommunityContext';
import { Avatar, NotificationBell } from './CommunityWidgets';
import '../styles/student-navigation.css';

export default function Navbar({ homeNavigation = false }) {
  const { user, logout, isAdmin } = useAuth();
  const { friendships } = useCommunity();
  const location = useLocation(), navigate = useNavigate();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const hub = user && !isAdmin && !homeNavigation && !location.pathname.startsWith('/admin');
  const [compact, setCompact] = useState(() => {
    try { return localStorage.getItem('study-compact') === 'yes'; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const tabs = user ? [
    { to: '/dashboard', label: 'Tổng quan', icon: FiHome, active: location.pathname === '/dashboard' && location.hash !== '#my-classes' },
    { to: '/community', label: 'Cộng đồng', icon: FiHeart, active: location.pathname.startsWith('/community') },
    { to: '/bai-viet', label: 'Bài viết', icon: FiBookOpen, active: location.pathname.startsWith('/bai-viet') },
    // Admins open it from the admin sidebar.
    ...(!isAdmin ? [{ to: '/mo-phong', label: 'Mô phỏng', icon: FiBox, active: location.pathname === '/mo-phong' }] : []),
    ...(!isAdmin ? [{ to: '/homeworks', label: 'Bài tập', icon: FiBookOpen, active: location.pathname.startsWith('/homeworks') }] : []),
    { to: '/classes', label: 'Lớp học', icon: FiLayers, active: location.pathname === '/classes' || location.pathname.startsWith('/class/') || location.pathname.startsWith('/lesson') || location.pathname.startsWith('/courses/') },
    ...(!isAdmin ? [{ to: '/dashboard#my-classes', label: 'Lớp học của tôi', icon: FiUsers, active: location.pathname === '/dashboard' && location.hash === '#my-classes' }] : []),
    ...(!isAdmin ? [{ to: '/exams', label: 'Đề kiểm tra', icon: FiClipboard, active: location.pathname.startsWith('/exams') }] : [{ to: '/admin', label: 'Quản trị', icon: FiSettings, active: location.pathname.startsWith('/admin') }]),
  ] : [{ to: '/classes', label: 'Lớp học', icon: FiLayers, active: location.pathname === '/classes' }, { to: '/bai-viet', label: 'Bài viết', icon: FiBookOpen, active: location.pathname.startsWith('/bai-viet') }, { to: '/mo-phong', label: 'Mô phỏng', icon: FiBox, active: location.pathname === '/mo-phong' }];
  useEffect(() => { setDropdownOpen(false); }, [location.pathname, location.search]);
  useEffect(() => {
    if (!dropdownOpen && !mobileOpen) return;
    const close = event => { if (event.key === 'Escape') { setDropdownOpen(false); setMobileOpen(false); } };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [dropdownOpen, mobileOpen]);
  useEffect(() => { setMobileOpen(false); }, [location]);
  const links = hub ? ['/dashboard','/classes','/homeworks','/exams','/community','/dashboard#my-classes','/mo-phong','/bai-viet']
    .map(path => tabs.find(tab => tab.to === path)).filter(Boolean) : tabs;
  return <header className={hub ? 'student-topbar hub-bar' + (compact ? ' compact' : '') : 'student-topbar'} data-theme={dark ? 'dark' : 'light'}>
    <div className="student-topbar-inner">
      <div className="student-topbar-main">
        {hub && <button className="hub-toggle" aria-label={compact ? 'Mở rộng menu' : 'Thu gọn menu'} onClick={() => {
          setCompact(!compact);
          try { localStorage.setItem('study-compact', compact ? 'no' : 'yes'); } catch { /* optional */ }
        }}>{compact ? <FiChevronsRight/> : <FiChevronsLeft/>}</button>}
        {hub && <button className="hub-mobile" aria-expanded={mobileOpen} aria-label="Menu" onClick={() => setMobileOpen(!mobileOpen)}>{mobileOpen ? <FiX/> : <FiMenu/>}</button>}
        <Link to={user ? '/dashboard' : '/'} className="student-school-brand" aria-label="Toán Thầy Hiếu">
          {hub ? <FiBookOpen className="hub-logo"/> : <span className="student-school-mark" aria-hidden="true">
            <svg viewBox="0 0 48 48" focusable="false">
              <g fill="#fff" fillOpacity=".3"><rect x="6" y="6" width="16" height="16" rx="5" /><rect x="26" y="6" width="16" height="16" rx="5" /><rect x="6" y="26" width="16" height="16" rx="5" /><rect x="26" y="26" width="16" height="16" rx="5" /></g>
              <g stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 14h8M14 10v8M30 14h8M11 31l6 6M17 31l-6 6M30 34h8" />
                <circle cx="34" cy="30" r="1.2" fill="currentColor" stroke="none" /><circle cx="34" cy="38" r="1.2" fill="currentColor" stroke="none" />
              </g>
            </svg>
          </span>}
          <span>Toán Thầy Hiếu<small>Học cùng nhau, lớn cùng nhau.</small></span>
        </Link>
        <div className="student-topbar-actions">
          {user && <ThemeToggle />}
          {user && friendships.incoming.length > 0 && <Link to="/community?tab=friends" aria-label={`${friendships.incoming.length} lời mời kết bạn`} className="student-invitation-link"><FiUsers /><span>{friendships.incoming.length}<span className="student-invitation-label"> lời mời</span></span></Link>}
          {user && <NotificationBell />}
          {user ? <div className="student-account-menu">
            <button aria-label="Menu tài khoản" aria-expanded={dropdownOpen} onClick={() => setDropdownOpen(v => !v)} className="student-account-trigger"><Avatar person={user} /><span className="student-account-name">{user.name}</span><FiChevronDown className="student-account-chevron" /></button>
            {dropdownOpen && <><button className="student-menu-backdrop" aria-label="Đóng menu tài khoản" onClick={() => setDropdownOpen(false)} /><div className="student-account-dropdown">
              <div className="student-menu-identity"><b>{user.name}</b><small>{user.email}</small></div>
              <Link to="/dashboard"><FiHome /> Tổng quan học tập</Link>
              <Link to={`/community?author=${user._id}`}><FiUser /> Tường của tôi</Link>
              <Link to="/account"><FiSettings /> Cài đặt tài khoản</Link>
              <Link to="/community?tab=friends"><FiUsers /> Bạn bè & lời mời</Link>
              {isAdmin && <Link to="/admin"><FiSettings /> Quản trị viên</Link>}
              <Link to="/account#password"><FiLock /> Đổi mật khẩu</Link>
              <button className="student-logout" onClick={() => { logout(); navigate('/login'); }}><FiLogOut /> Đăng xuất</button>
            </div></>}
          </div> : <div className="student-guest-actions"><Link to="/login">Đăng nhập</Link><Link className="student-register" to="/register">Đăng ký</Link></div>}
        </div>
      </div>
      {hub && mobileOpen && <button className="hub-scrim" aria-label="Đóng menu" onClick={() => setMobileOpen(false)}/>}
      <nav className={'student-primary-tabs' + (mobileOpen ? ' open' : '')} aria-label={homeNavigation && !user ? 'Khám phá Toán Thầy Hiếu' : 'Điều hướng học sinh'}>{homeNavigation && !user ? <><a className="student-primary-tab" href="#cach-hoc">Cách học cùng thầy</a><a className="student-primary-tab" href="#lop-hoc">Lớp học</a><Link className="student-primary-tab" to="/bai-viet">Bài viết</Link><Link className="student-primary-tab" to="/mo-phong">Mô phỏng</Link><a className="student-primary-tab" href="#bat-dau">Hướng dẫn bắt đầu</a></> : links.map(({ to, label, icon: Icon, active }) => <Link title={label} aria-label={label} key={to} to={to} aria-current={active ? 'page' : undefined} className={`student-primary-tab ${active ? 'is-active' : ''}`}><Icon /><span>{label}</span></Link>)}{hub && <Link className="student-primary-tab hub-settings" to="/account" title="Cài đặt" aria-label="Cài đặt"><FiSettings/><span>Cài đặt</span></Link>}</nav>
    </div>
  </header>;
}
