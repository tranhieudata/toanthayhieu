import { Outlet, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { FiHome, FiUsers, FiCalendar, FiLogOut, FiMenu, FiCheckSquare, FiFile, FiDollarSign, FiSettings, FiTrendingUp, FiClipboard, FiBookOpen, FiLock, FiBox, FiZap } from 'react-icons/fi';
import { useState } from 'react';
import { NotificationBell } from '../../components/CommunityWidgets';
import { FriendRequestNotice } from '../../components/CommunityFriends';
import { useCommunity } from '../../context/CommunityContext';
import { ThemeToggle } from '../../components/ThemeControls';

const navItems = [
  { to: '/admin', icon: <FiHome />, label: 'Tổng quan', exact: true },
  { to: '/admin/assistant', icon: <FiZap />, label: 'Trợ lý AI' },
  { to: '/admin/content', icon: <FiFile />, label: 'Quản lý nội dung' },
  { to: '/admin/teaching-sessions', icon: <FiBookOpen />, label: 'Buổi dạy' },
  { to: '/admin/students', icon: <FiUsers />, label: 'Học sinh' },
  { to: '/admin/classes', icon: <FiCalendar />, label: 'Lớp học' },
  { to: '/admin/enrollments', icon: <FiCheckSquare />, label: 'Đơn xét duyệt' },
  { to: '/admin/exams', icon: <FiClipboard />, label: 'Tạo Đề' },
  { to: '/admin/mo-phong', icon: <FiBox />, label: 'Mô phỏng' },
  { to: '/admin/exam-grading', icon: <FiCheckSquare />, label: 'Chấm đề kiểm tra' },
  { to: '/admin/homeworks', icon: <FiBookOpen />, label: 'Bài tập' },
  { to: '/admin/tuition', icon: <FiDollarSign />, label: 'Tính học phí' },
  { to: '/admin/revenue', icon: <FiTrendingUp />, label: 'Sổ doanh thu' },
  { to: '/admin/settings', icon: <FiSettings />, label: 'Cài đặt' },
];

const communityLinks = [
  { to: '/admin/community', icon: <FiUsers />, label: 'Cộng đồng & thử thách' },
  { to: '/community?tab=friends', icon: <FiUsers />, label: 'Bạn bè & trò chuyện' },
  { to: '/new?manage=true', icon: <FiFile />, label: 'Bài viết & SEO' },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { friendships } = useCommunity();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isContentManager = location.pathname === '/admin/content';

  const renderLink = ({ to, icon, label, exact }) => {
    const active = exact ? location.pathname === to : location.pathname.startsWith(to);
    return (
      <Link
        key={to}
        to={to}
        aria-current={active ? 'page' : undefined}
        onClick={() => setSidebarOpen(false)}
        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${active ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-800 hover:text-white'}`}
      >
        {icon} {label}
      </Link>
    );
  };

  return (
    <div className="admin-layout flex h-screen bg-gray-100 overflow-hidden">
      {/* Sidebar */}
      <aside className={`admin-sidebar fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col bg-gray-900 text-white transform transition-transform duration-300 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0 lg:static`}>
        <div className="shrink-0 p-6 border-b border-gray-700">
          <Link to="/" className="text-xl font-bold text-blue-400">Toán Thầy Hiếu</Link>
          <p className="text-xs text-gray-400 mt-1">Quản trị viên</p>
        </div>
        <nav className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          <div className="shrink-0 space-y-1">{navItems.map(renderLink)}</div>
          <div className="mt-auto shrink-0 space-y-1 border-t border-gray-700 pt-3">
            {communityLinks.map(renderLink)}
          </div>
        </nav>
        <div className="shrink-0 p-4 border-t border-gray-700">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-sm font-medium">
              {user?.name?.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="text-sm font-medium text-white">{user?.name}</div>
              <div className="text-xs text-gray-400">Admin</div>
            </div>
          </div>
          <Link to="/account" className="flex items-center gap-2 text-gray-400 hover:text-blue-400 text-sm w-full mb-2">
            <FiSettings /> Cài đặt tài khoản
          </Link>
          <button onClick={logout} className="flex items-center gap-2 text-gray-400 hover:text-red-400 text-sm w-full">
            <FiLogOut /> Đăng xuất
          </button>
        </div>
      </aside>

      {/* Overlay */}
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <header className={`bg-white shadow-sm flex items-center gap-4 ${isContentManager ? 'px-4 py-2' : 'px-6 py-4'}`}>
          <button onClick={() => setSidebarOpen(true)} className="lg:hidden text-gray-500">
            <FiMenu className="text-xl" />
          </button>
          <h2 className="font-semibold text-gray-900 text-sm sm:text-base">Quản trị hệ thống</h2>
          <div className="ml-auto flex items-center gap-3">
            <ThemeToggle />
            <Link to="/community?tab=friends" className="text-xs font-medium text-blue-700 rounded-full bg-blue-50 px-3 py-2">Bạn bè{friendships.incoming.length > 0 && <span className="ml-2 rounded-full bg-red-500 text-white px-2 py-0.5">{friendships.incoming.length}</span>}</Link>
            <NotificationBell />
          </div>
        </header>
        <main className={isContentManager ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : 'flex-1 overflow-y-auto p-6'}>
          <FriendRequestNotice />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
