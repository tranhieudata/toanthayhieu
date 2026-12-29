import TodayShortcuts from './TodayShortcuts';
import StudyGeometry from './StudyGeometry';
import { Link } from 'react-router-dom';
import { FiArrowRight, FiBookOpen, FiPlay, FiEdit3, FiClock } from 'react-icons/fi';

const submitted = sub => sub?.status === 'graded' || sub?.submissionImages?.length > 0;
const due = hw => hw.dueDate ? new Date(hw.dueDate).getTime() : Infinity;

export default function StudyOverview({ user, enrollments, homeworks, submissions, status, loading }) {
  const classes = enrollments.filter(e => e.status === 'approved' && e.class).map(e => e.class);
  let last;
  try { last = JSON.parse(localStorage.getItem('latest-lesson:' + user._id)); } catch { /* Private browsing */ }
  const current = last?.id && classes.find(c => (!last.classId || c._id === last.classId)
    && c.courses?.some(course => course?._id === last.courseId));
  const course = classes.find(c => c.courses?.length)?.courses[0];
  const target = current ? '/lesson/' + last.id + (last.classId ? '?class=' + current._id : '') : course ? '/courses/' + course._id : classes.length ? '#my-classes' : '/classes';
  const now = new Date();
  const monday = new Date(now);
  monday.setHours(0,0,0,0);
  monday.setDate(now.getDate() - (now.getDay() + 6) % 7);
  const end = new Date(monday);
  end.setDate(monday.getDate() + 7);
  const week = homeworks.filter(hw => due(hw) >= monday && due(hw) < end);
  const done = week.filter(hw => submitted(submissions[hw._id])).length;
  const pct = week.length ? Math.round(done / week.length * 100) : 0;
  const pending = homeworks.filter(hw => !submitted(submissions[hw._id]))
    .sort((a,b) => Number(due(a)<now) - Number(due(b)<now) || due(a)-due(b));
  const schedule = classes.flatMap(c => (c.schedules || []).filter(s => s.startTime && s.dayOfWeek === now.getDay())
    .map(s => ({ ...s, name:c.name, id:c._id }))).sort((a,b) => a.startTime.localeCompare(b.startTime));
  const message = status === 'error' ? 'Chưa tải đủ dữ liệu bài tập.' : status === 'loading' ? 'Đang tải bài tập…' : '';
  return <section className="hub-overview">
    <h1>Chào {user.name}!</h1>
    <TodayShortcuts />
    <div className="hub-grid">
      <article className="hub-feature">
        <StudyGeometry />
        <div>
          <small>{current ? last.course : classes[0]?.name || 'Toán Thầy Hiếu'}</small>
          <h2>{loading ? 'Đang tải lớp học…' : current ? last.title : course?.title || (classes.length ? 'Lớp học của tôi' : 'Khám phá lớp học')}</h2>
          {current && last.total > 0 && <div className="hub-position"><progress value={last.position} max={last.total}/> Bài {last.position}/{last.total}</div>}
          {!loading && <Link to={target}><FiPlay fill="currentColor"/>{current ? 'Học tiếp' : course ? 'Mở khóa học' : 'Xem lớp học'}</Link>}
        </div>
      </article>
      <article><h2>Lịch học hôm nay</h2>
        {schedule.map((s,i) => <Link className="hub-slot" key={i} to={'/class/'+s.id}><time>{s.startTime}</time>{s.name}</Link>)}
        {!schedule.length && <p>{loading ? 'Đang tải…' : 'Hôm nay chưa có lịch học.'}</p>}
      </article>
      <article><h2><Link to="/homeworks">Bài tập cần làm <FiArrowRight/></Link></h2>
        {message || !pending.length ? <p>{message || 'Bạn không còn bài tập cần nộp.'}</p> : pending.slice(0,3).map((hw,i) =>
          <Link className="hub-task" key={hw._id} to={'/homeworks?homework='+hw._id}>
            <span>{[<FiEdit3/>,<FiBookOpen/>,<FiClock/>][i]}</span><strong>{hw.title}</strong>
            <time className={due(hw) < now ? 'late' : ''}>{!hw.dueDate ? 'Không thời hạn' : (due(hw) < now ? 'Quá hạn · ' : '') + new Date(hw.dueDate).toLocaleString('vi-VN',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</time><FiArrowRight/>
          </Link>)}
      </article>
      <article><h2>Tiến độ tuần</h2>
        {message || !week.length ? <p>{message || 'Tuần này chưa có bài tập đến hạn.'}</p> :
          <div className="hub-ring" style={{'--percent':pct+'%'}}><strong>{pct}%</strong><span>{done}/{week.length} bài đã nộp</span></div>}
      </article>
    </div>
  </section>;
}
