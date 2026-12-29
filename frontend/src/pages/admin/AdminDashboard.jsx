import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import TodayShortcuts from '../../components/TodayShortcuts';
import WeeklyTeachingSchedule from '../../components/WeeklyTeachingSchedule';
import StudyGeometry from '../../components/StudyGeometry';
import { FiUsers, FiBookOpen, FiArrowRight, FiCalendar, FiLogIn, FiClock, FiEdit3, FiCheckSquare, FiClipboard, FiLayers } from 'react-icons/fi';

const shortcuts = [
  ['/admin/content', FiBookOpen, 'Quản lý nội dung'],
  ['/admin/lessons/new', FiEdit3, 'Soạn bài giảng'],
  ['/admin/exams/new', FiClipboard, 'Tạo đề kiểm tra'],
  ['/admin/exam-grading', FiCheckSquare, 'Chấm đề kiểm tra'],
];

const formatLoginTime = value => value ? new Date(value).toLocaleTimeString('vi-VN', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok',
}) : '';

function useOverviewData(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api.get(path, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result.data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [path, attempt]);
  function retry() {
    setError(false);
    setAttempt(value => value + 1);
  }
  return { data, error, retry };
}

export default function AdminDashboard() {
  const { data: stats, error: statsError, retry: retryStats } = useOverviewData('/users/admin/stats');
  const { data: classes, error: classError, retry: retryClasses } = useOverviewData('/classes');
  const cards = [
    ['/admin/students', FiUsers, 'Học sinh', stats?.totalUsers],
    ['/admin/classes', FiLayers, 'Lớp học', classes?.length],
    ['/admin/content', FiBookOpen, 'Khóa học', stats?.totalCourses],
    ['/admin/enrollments', FiCheckSquare, 'Đăng ký học', stats?.totalEnrollments],
  ];
  const percent = stats?.totalUsers ? Math.round(100 * stats.loggedInToday / stats.totalUsers) : 0;
  const today = new Date().toLocaleDateString('vi-VN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok',
  });

  return <div className="admin-overview">
    <div className="admin-intro">
      <article className="hub-feature">
        <StudyGeometry/>
        <div>
          <small>{today}</small>
          <h1>Tổng quan<br/>giảng dạy</h1>
          <Link to="/admin/teaching-sessions"><FiCalendar/>Buổi dạy <FiArrowRight/></Link>
        </div>
      </article>
      <section className="card admin-shortcuts">
        <h2>Thao tác nhanh</h2>
        <div>{shortcuts.map(([path, Icon, title]) =>
          <Link key={path} to={path}><Icon/>{title}</Link>)}</div>
      </section>
    </div>
    <TodayShortcuts admin />
    {statsError && <p role="alert">Không tải được thống kê. <button className="underline" onClick={retryStats}>Thử lại</button></p>}
    {classError && <p role="alert">Không tải được lớp và lịch dạy. <button className="underline" onClick={retryClasses}>Thử lại</button></p>}
    <div className="admin-figures">
      {cards.map(([path, Icon, label, count]) =>
        <Link className="card" key={label} to={path}>
          <Icon/><div><strong>{count ?? '—'}</strong><span>{label}</span></div>
        </Link>)}
    </div>
    {classes ? <WeeklyTeachingSchedule classes={classes}/> : !classError && <p role="status">Đang tải lịch dạy…</p>}
    {stats && <div className="admin-activity">
      <div className="card p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="flex items-center gap-2"><FiLogIn/> Đăng nhập gần đây</h2>
          <span className="text-sm text-gray-500">{stats.loggedInToday} học sinh hôm nay</span>
        </div>
        {stats.todayLoginUsers?.length ? (
          <div className="divide-y divide-gray-100">
            {stats.todayLoginUsers.map((user) => (
              <div key={user._id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  {user.avatar ? (
                    <img src={user.avatar} alt={user.name} className="w-9 h-9 rounded-full object-cover" />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-sm font-semibold">
                      {user.name?.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-medium text-gray-900 truncate">{user.name}</div>
                    <div className="text-xs text-gray-500 truncate">{user.email}</div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-medium text-gray-800 flex items-center justify-end gap-1">
                    <FiClock className="text-gray-400" />
                    {formatLoginTime(user.lastLoginAt)}
                  </div>
                  <div className="text-xs text-gray-400">{user.loginCount || 0} lần đăng nhập</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-sm text-gray-400">Chưa có học sinh nào đăng nhập hôm nay.</div>
        )}
      </div>

      <section className="card p-5">
        <h2>Hoạt động hôm nay</h2>
        <div className="hub-ring" style={{ '--percent': percent + '%' }}>
          <strong>{percent}%</strong>
          <span>đã đăng nhập</span>
        </div>
        <dl>
          <div><dt>Tài khoản hoạt động</dt><dd>{stats.activeUsers}</dd></div>
          <div><dt>Tài khoản bị khóa</dt><dd>{stats.inactiveUsers}</dd></div>
        </dl>
        <Link to="/admin/enrollments">Xét duyệt đơn vào lớp <FiArrowRight/></Link>
      </section>
    </div>}
  </div>;
}
