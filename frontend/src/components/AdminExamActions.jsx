import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiEdit2, FiEye, FiMinusCircle, FiMoreHorizontal, FiPrinter, FiTrash2 } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../api/axios';

async function openParentPrintLink(examId) {
  const printWindow = window.open('', '_blank');
  try {
    const { data } = await api.post(`/exams/${examId}/print-link`);
    if (printWindow) {
      printWindow.location.href = data.parentPrintUrl;
    } else {
      window.location.href = data.parentPrintUrl;
    }
  } catch {
    printWindow?.close();
    toast.error('Không mở được link phụ huynh');
  }
}

export default function AdminExamActions({ exam, onView, editTo, onDelete, deleteDisabled, onRemove, removeDisabled }) {
  const details = useRef(null);
  const summary = useRef(null);
  const menu = useRef(null);
  const [position, setPosition] = useState(null);

  useEffect(() => {
    if (!position) return;
    const element = details.current;
    const close = () => { element.open = false; };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [position]);

  function positionMenu(event) {
    if (!event.currentTarget.open) {
      setPosition(null);
      return;
    }
    const { right, bottom, top } = summary.current.getBoundingClientRect();
    const { offsetHeight: height, offsetWidth: width } = menu.current;
    const y = bottom + height + 8 <= window.innerHeight ? bottom + 4 : top - height - 4;
    setPosition({ top: Math.max(4, y), left: Math.max(4, right - width) });
  }

  function closeAndFocus() {
    details.current.open = false;
    summary.current.focus();
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <button type="button" onClick={() => openParentPrintLink(exam._id)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-purple-50 px-3 py-2 text-sm font-medium text-purple-700 hover:bg-purple-100"
        title={`Mở bản in: ${exam.title}`}>
        <FiPrinter size={16} aria-hidden="true" /> In
      </button>
      <details ref={details} onToggle={positionMenu}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
        onKeyDown={event => { if (event.key === 'Escape' && event.currentTarget.open) closeAndFocus(); }}>
        <summary ref={summary} className="list-none cursor-pointer rounded-lg p-2 text-gray-500 hover:bg-gray-100 [&::-webkit-details-marker]:hidden"
          aria-label={`Thao tác với đề ${exam.title}`}><FiMoreHorizontal size={18} aria-hidden="true" /></summary>
        <div ref={menu} style={position ?? { visibility: 'hidden' }}
          className="fixed z-40 w-48 rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
          onClick={closeAndFocus}>
          <button type="button" onClick={onView} aria-haspopup="dialog" className="flex w-full items-center gap-2 rounded px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
            <FiEye aria-hidden="true" /> Xem đề
          </button>
          <Link to={editTo} className="flex items-center gap-2 rounded px-3 py-2 text-sm text-blue-600 hover:bg-blue-50">
            <FiEdit2 aria-hidden="true" /> Sửa đề
          </Link>
          {onRemove && <button type="button" onClick={onRemove} disabled={removeDisabled}
            className="flex w-full items-center gap-2 rounded px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40">
            <FiMinusCircle aria-hidden="true" /> Gỡ khỏi khóa học
          </button>}
          <button type="button" onClick={onDelete} disabled={deleteDisabled}
            className="flex w-full items-center gap-2 rounded px-3 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-40">
            <FiTrash2 aria-hidden="true" /> Xóa đề
          </button>
        </div>
      </details>
    </div>
  );
}
