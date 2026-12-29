import { useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import api from '../../api/axios';

export const errorText = (error, fallback) => error.response?.data?.message || fallback;

// The browser only allows the clipboard on https; the old way covers a local http address.
export async function copyText(text) {
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(text);
    else {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.append(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      if (!copied) throw new Error('copy');
    }
    toast.success('Đã sao chép');
    return true;
  } catch { toast.error('Trình duyệt không cho sao chép. Hãy bôi đen và sao chép tay.'); return false; }
}

// Follows a text that the server is writing, until it is ready or has failed.
export function useDraftPolling(draft, onChange) {
  const change = useRef(onChange);
  useEffect(() => { change.current = onChange; });
  const id = draft?.status === 'running' ? draft._id : '';
  useEffect(() => {
    if (!id) return undefined;
    let active = true, timer;
    const check = async () => {
      try {
        const { data } = await api.get(`/assistant/drafts/${id}`);
        if (!active) return;
        if (data.draft.status !== 'running') { change.current(data.draft); return; }
      } catch (error) {
        if (!active) return;
        if (error.response?.status === 404) { change.current(null); return; }
      }
      timer = setTimeout(check, 2500);
    };
    timer = setTimeout(check, 2000);
    return () => { active = false; clearTimeout(timer); };
  }, [id]);
}

export function Working({ children }) {
  return <p role="status" className="flex items-center gap-2 text-sm text-blue-700">
    <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600 motion-reduce:animate-none" aria-hidden="true" />{children}
  </p>;
}
