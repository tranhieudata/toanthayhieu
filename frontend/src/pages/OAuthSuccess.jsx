import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';

export default function OAuthSuccess() {
  const [params] = useSearchParams();
  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const token = params.get('token');
    if (!token) {
      navigate('/login', { replace: true });
      return;
    }
    const controller = new AbortController();
    api.get('/auth/me', { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(({ data: { user } }) => {
        if (controller.signal.aborted) return;
        login(token, user);
        const destination = user.restriction ? '/login' : user.role === 'admin' ? '/admin' : '/dashboard';
        navigate(destination, { replace: true });
      })
      .catch(() => { if (!controller.signal.aborted) navigate('/login', { replace: true }); });
    return () => controller.abort();
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
        <p className="text-gray-600">Đang xử lý đăng nhập...</p>
      </div>
    </div>
  );
}
