import toast from 'react-hot-toast';
import api from '../api/axios';

export async function openExamPrintLink(examId) {
  const printWindow = window.open('', '_blank');
  try {
    const { data } = await api.post(`/exams/${examId}/print-link`);
    if (!data.parentPrintUrl) throw new Error('Missing print link');
    (printWindow || window).location.href = data.parentPrintUrl;
  } catch {
    printWindow?.close();
    toast.error('Không mở được trang in đề kiểm tra');
  }
}
