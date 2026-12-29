import { lazy, Suspense } from 'react';
import { articleRedirect } from './utils/articleRedirect';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useParams, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CommunityProvider } from './context/CommunityContext';
import { ThemeProvider } from './context/ThemeContext';
import CommunityPage from './pages/CommunityPage';
import AdminCommunity from './pages/admin/AdminCommunity';
import AccountSupportDialog from './components/AccountSupportDialog';

// Public pages
import HomePage from './pages/HomePage';
import ArticlesPage from './pages/ArticlesPage';
import ArticlePage from './pages/ArticlePage';
import AdminArticleEditor from './pages/admin/AdminArticleEditor';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import CourseDetailPage from './pages/CourseDetailPage';
import LessonPage from './pages/LessonPage';
import DotArticlesPage from './pages/DotArticlesPage';
import LessonDetailPage from './pages/LessonDetailPage';
import ExercisePage from './pages/ExercisePage';
import OAuthSuccess from './pages/OAuthSuccess';
import DashboardPage from './pages/DashboardPage';
import ClassesPage from './pages/ClassesPage';
import ClassDetailPage from './pages/ClassDetailPage';
import StudentHomeworkPage from './pages/StudentHomeworkPage';
import AccountSettingsPage from './pages/AccountSettingsPage';
import PublicHomeworkPrintPage from './pages/PublicHomeworkPrintPage';

// Admin pages
import AdminLayout from './pages/admin/AdminLayout';
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminStudents from './pages/admin/AdminStudents';
import AdminClasses from './pages/admin/AdminClasses';
import AdminEnrollments from './pages/admin/AdminEnrollments';
import AdminContentManager from './pages/admin/AdminContentManager';
import AdminTuition from './pages/admin/AdminTuition';
import AdminRevenue from './pages/admin/AdminRevenue';
import AdminSettings from './pages/admin/AdminSettings';
import AdminLessons from './pages/admin/AdminLessons';
import AdminLessonEditor from './pages/admin/AdminLessonEditor';
import AdminExams from './pages/admin/AdminExams';
import AdminExamEditor from './pages/admin/AdminExamEditor';
import AdminExamGrade from './pages/admin/AdminExamGrade';
import AdminExamGrading from './pages/admin/AdminExamGrading';
import AdminHomework from './pages/admin/AdminHomework';
import AdminTeachingSessions from './pages/admin/AdminTeachingSessions';
import AdminAssistant from './pages/admin/AdminAssistant';
import StudentExamsPage from './pages/StudentExamsPage';
import StudentExamDetailPage from './pages/StudentExamDetailPage';

// Loaded only when somebody opens the simulator, so other pages stay as light as before.
const GeometryPage = lazy(() => import('./pages/GeometryPage'));
const Simulator = props => <Suspense fallback={<div role="status" aria-label="Đang tải trang mô phỏng" className="flex items-center justify-center h-screen"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div></div>}><GeometryPage {...props} /></Suspense>;

const LegacyExamGradeRedirect = () => {
  const { id } = useParams();
  return <Navigate to={`/admin/exam-grading/${id}`} replace />;
};

const PrivateRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center h-screen"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div></div>;
  return user ? children : <Navigate to="/login" />;
};

const AdminRoute = ({ children }) => {
  const { user, loading, isAdmin } = useAuth();
  if (loading) return <div className="flex items-center justify-center h-screen"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div></div>;
  if (!user) return <Navigate to="/login" />;
  if (!isAdmin) return <Navigate to="/" />;
  return children;
};

const GuestHomeRoute = () => {
  const { user, loading, isAdmin } = useAuth();
  if (loading) return <div className="flex items-center justify-center h-screen"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div></div>;
  if (user) return <Navigate to={isAdmin ? '/admin' : '/dashboard'} replace />;
  return <HomePage />;
};

function AccountAccess({ children }) {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  if (loading) return <div role="status" aria-label="Đang kiểm tra tài khoản" className="flex h-screen items-center justify-center"><div className="h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600" /></div>;
  if (user?.restriction) {
    return <AccountSupportDialog reason={user.restriction} onLogout={() => {
      logout();
      navigate('/login', { replace: true });
    }} />;
  }
  return children;
}

function LegacyArticleRedirect() {
  const { pathname, search, hash } = useLocation();
  return <Navigate replace to={{ pathname: articleRedirect(pathname) || '/bai-viet', search, hash }} />;
}

function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
      <BrowserRouter>
      <AccountAccess>
      <CommunityProvider>
        <Toaster position="top-right" toastOptions={{ style: { background: 'var(--theme-surface)', color: 'var(--theme-text)', border: '1px solid var(--theme-border)' } }} />
        <Routes>
          <Route path="/" element={<GuestHomeRoute />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/classes" element={<ClassesPage />} />
          <Route path="/new/*" element={<LegacyArticleRedirect />} />
          <Route path="/bai-viet" element={<ArticlesPage />} />
          <Route path="/dot/articles" element={<DotArticlesPage />} />
          <Route path="/bai-viet/write" element={<AdminRoute><AdminArticleEditor /></AdminRoute>} />
          <Route path="/bai-viet/:slug/edit" element={<AdminRoute><AdminArticleEditor /></AdminRoute>} />
          <Route path="/bai-viet/:slug" element={<ArticlePage />} />
          <Route path="/mo-phong" element={<Simulator />} />
          <Route path="/print/homework/:token" element={<PublicHomeworkPrintPage />} />
          <Route path="/print/exam/:token" element={<PublicHomeworkPrintPage source="exam" />} />
          <Route path="/courses/:id" element={<CourseDetailPage />} />
          <Route path="/oauth-success" element={<OAuthSuccess />} />
          <Route path="/dashboard" element={<PrivateRoute><DashboardPage /></PrivateRoute>} />
          <Route path="/community" element={<PrivateRoute><CommunityPage /></PrivateRoute>} />
          <Route path="/account" element={<PrivateRoute><AccountSettingsPage /></PrivateRoute>} />
          <Route path="/change-password" element={<PrivateRoute><Navigate to="/account#password" replace /></PrivateRoute>} />
          <Route path="/class/:classId" element={<PrivateRoute><ClassDetailPage /></PrivateRoute>} />
          <Route path="/lesson/:lessonId" element={<PrivateRoute><LessonDetailPage /></PrivateRoute>} />
          <Route path="/lessons/:id" element={<PrivateRoute><LessonPage /></PrivateRoute>} />
          <Route path="/exercises/:id" element={<PrivateRoute><ExercisePage /></PrivateRoute>} />
          <Route path="/homeworks" element={<PrivateRoute><StudentHomeworkPage /></PrivateRoute>} />
          <Route path="/exams" element={<PrivateRoute><StudentExamsPage /></PrivateRoute>} />
          <Route path="/exams/:id" element={<PrivateRoute><StudentExamDetailPage /></PrivateRoute>} />
          <Route path="/admin" element={<AdminRoute><AdminLayout /></AdminRoute>}>
            <Route index element={<AdminDashboard />} />
            <Route path="content" element={<AdminContentManager />} />
            <Route path="lessons" element={<AdminLessons />} />
            <Route path="lessons/new" element={<AdminLessonEditor />} />
            <Route path="lessons/:id/edit" element={<AdminLessonEditor />} />
            <Route path="lessons/:id" element={<AdminLessonEditor />} />
            <Route path="students" element={<AdminStudents />} />
            <Route path="classes" element={<AdminClasses />} />
            <Route path="teaching-sessions" element={<AdminTeachingSessions />} />
            <Route path="assistant" element={<AdminAssistant />} />
            <Route path="enrollments" element={<AdminEnrollments />} />
            <Route path="exams" element={<AdminExams />} />
            <Route path="exams/new" element={<AdminExamEditor />} />
            <Route path="exams/:id/edit" element={<AdminExamEditor />} />
            <Route path="exams/:id/grade" element={<LegacyExamGradeRedirect />} />
            <Route path="mo-phong" element={<Simulator embedded />} />
            <Route path="exam-grading" element={<AdminExamGrading />} />
            <Route path="exam-grading/:id" element={<AdminExamGrade />} />
            <Route path="homeworks" element={<AdminHomework />} />
            <Route path="tuition" element={<AdminTuition />} />
            <Route path="revenue" element={<AdminRevenue />} />
            <Route path="settings" element={<AdminSettings />} />
            <Route path="community" element={<AdminCommunity />} />
          </Route>
        </Routes>
      </CommunityProvider>
      </AccountAccess>
      </BrowserRouter>
      </ThemeProvider>
    </AuthProvider>
  );
}

export default App;
