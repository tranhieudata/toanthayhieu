import { useEffect, useRef } from 'react';

const messages = {
  ACCOUNT_PENDING_APPROVAL: {
    title: 'Tài khoản đang chờ duyệt',
    description: 'Tài khoản đã được tạo. Em hãy gửi email hoặc số điện thoại đăng ký cho thầy Hiếu qua Zalo để được duyệt tài khoản.',
  },
  ACCOUNT_LOCKED: {
    title: 'Tài khoản đã bị khóa',
    description: 'Em hãy liên hệ thầy Hiếu qua Zalo để được hỗ trợ mở khóa tài khoản.',
  },
  forgotPassword: {
    title: 'Quên mật khẩu',
    description: 'Em hãy gửi email hoặc số điện thoại đăng ký cho thầy Hiếu qua Zalo để được cấp mật khẩu mới.',
  },
};

export default function AccountSupportDialog({ reason, onDismiss, onLogout }) {
  const dialog = useRef(null);
  const { title, description } = messages[reason];

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="account-support-title"
      aria-describedby="account-support-description"
      className="card m-auto w-11/12 max-w-md p-6 text-gray-900 backdrop:bg-slate-900/60 sm:p-8"
      onCancel={event => { event.preventDefault(); onDismiss?.(); }}
    >
      <h1 id="account-support-title" className="text-xl font-bold">{title}</h1>
      <p id="account-support-description" className="mt-3 text-sm leading-relaxed text-gray-600">{description}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href="https://zalo.me/0382468988" target="_blank" rel="noopener noreferrer" className="btn-primary text-center">
          Liên hệ Zalo 0382 468 988
        </a>
        <button type="button" className="btn-secondary" onClick={onLogout || onDismiss}>
          {onLogout ? 'Đăng xuất' : 'Đóng'}
        </button>
      </div>
    </dialog>
  );
}
