import { useEffect, useRef, useState } from 'react';
import { FiCopy, FiSend, FiTrash2 } from 'react-icons/fi';
import api from '../../api/axios';
import ReviewText from '../ReviewText';
import { Working, copyText, errorText } from './shared';

const IDEAS = ['Hôm nay tôi cần làm gì?', 'Tuần này lớp nào còn buổi chưa có bài?', 'Những em nào cần quan tâm thêm?', 'Cho 5 câu khởi động 10 phút về hệ phương trình'];

export default function AssistantChat({ messages, onChange }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const end = useRef(null);
  useEffect(() => { if (messages.length) end.current?.scrollIntoView({ block: 'nearest' }); }, [messages, busy]);

  const send = async question => {
    const content = question.trim();
    if (!content || busy) return;
    const next = [...messages, { role: 'user', text: content }];
    onChange(next); setText(''); setError(''); setBusy(true);
    try {
      const { data } = await api.post('/assistant/chat', { messages: next });
      onChange([...next, { role: 'assistant', text: data.text }]);
    } catch (err) {
      // The question goes back to the box so that it can be sent again.
      onChange(messages); setText(content); setError(errorText(err, 'Trợ lý chưa trả lời được. Vui lòng thử lại.'));
    } finally { setBusy(false); }
  };

  return <div className="card flex h-[calc(100dvh-22rem)] min-h-[26rem] flex-col">
    <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5" aria-live="polite">
      {!messages.length && <div>
        <p className="max-w-prose text-gray-700">Hỏi về lịch dạy, bài đã dạy, kết quả của học sinh, hoặc nhờ soạn câu hỏi. Trợ lý chỉ đọc dữ liệu, không tự sửa gì trên web.</p>
        <div className="mt-4 flex flex-wrap gap-2">{IDEAS.map(idea => <button key={idea} type="button" disabled={busy} onClick={() => send(idea)} className="rounded-lg border border-gray-300 px-3 py-2 text-left text-sm text-gray-700 hover:border-blue-400">{idea}</button>)}</div>
      </div>}
      {messages.map((message, index) => message.role === 'user'
        ? <p key={index} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-xl bg-blue-50 px-4 py-2.5 text-gray-900">{message.text}</p>
        : <div key={index} className="max-w-prose">
          <div className="overflow-x-auto whitespace-pre-wrap break-words leading-relaxed text-gray-800"><ReviewText>{message.text}</ReviewText></div>
          <button type="button" onClick={() => copyText(message.text)} className="mt-1 inline-flex items-center gap-1.5 py-1 text-sm text-gray-500 hover:text-blue-700"><FiCopy /> Sao chép</button>
        </div>)}
      {busy && <Working>Đang trả lời...</Working>}
      <div ref={end} />
    </div>
    {error && <p role="alert" className="px-4 pb-2 text-sm text-red-600">{error}</p>}
    <form onSubmit={event => { event.preventDefault(); send(text); }} className="flex items-end gap-2 border-t border-gray-100 p-3">
      <textarea aria-label="Câu hỏi cho trợ lý" rows={2} maxLength={4000} value={text} onChange={event => setText(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(text); } }}
        placeholder="Nhập câu hỏi" className="input-field min-w-0 flex-1 resize-none" />
      {messages.length > 0 && <button type="button" disabled={busy} title="Xóa cuộc trò chuyện" aria-label="Xóa cuộc trò chuyện" onClick={() => { if (window.confirm('Xóa cuộc trò chuyện này?')) onChange([]); }} className="rounded-lg p-3 text-gray-500 hover:bg-gray-100"><FiTrash2 /></button>}
      <button type="submit" disabled={busy || !text.trim()} aria-label="Gửi" className="btn-primary p-3"><FiSend /></button>
    </form>
  </div>;
}
