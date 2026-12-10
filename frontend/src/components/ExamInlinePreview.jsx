import { useEffect, useState } from 'react';
import api, { getUploadUrl } from '../api/axios';
import ArticleContent from './ArticleContent';

function escapeText(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function attachmentUrl(file) {
  if (typeof file.url !== 'string' || !file.url) return null;
  try {
    const url = new URL(getUploadUrl(file.url), window.location.origin);
    return ['https:', 'http:'].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

export function ExamQuestionBody({ paper }) {
  const description = paper.description ?? paper.content ?? '';
  const body = new DOMParser().parseFromString(description, 'text/html').body;
  const hasContent = Boolean(body.textContent.trim() || body.querySelector('img, table'));
  const { multipleChoice = [], essay = [] } = paper.examPackage?.questions || {};
  const attachments = (paper.pdfAttachments || []).map(file => ({ file, url: attachmentUrl(file) })).filter(item => item.url);

  return (
    <div className="space-y-3 overflow-x-auto">
      {hasContent ? <ArticleContent content={description} /> : (
        <>
          {multipleChoice.map((question, index) => (
            <div key={index} className="text-sm">
              <ArticleContent content={`<p><strong>Câu ${escapeText(question.number || index + 1)}.</strong> ${escapeText(question.question)}</p>
                ${Object.entries(question.options || {}).map(([key, value]) => `<p>${escapeText(key)}. ${escapeText(value)}</p>`).join('')}`} />
            </div>
          ))}
          {essay.map((question, index) => (
            <ArticleContent key={index} content={`<p><strong>Bài ${escapeText(question.number || index + 1)}.</strong> ${escapeText(question.question)}</p>`} />
          ))}
        </>
      )}
      {attachments.map(({ file, url }, index) => {
        const label = file.filename || `Đề bài ${index + 1}.pdf`;
        return <div key={`${url.href}-${index}`} className="space-y-2">
          <a href={url.href} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-blue-700 hover:underline">{label}</a>
          {url.pathname.toLowerCase().endsWith('.pdf') && (
            <object data={url.href} type="application/pdf" aria-label={label} className="h-[55vh] w-full rounded border">
              <p className="p-3 text-sm text-gray-600">Dùng liên kết phía trên để mở tệp PDF.</p>
            </object>
          )}
        </div>;
      })}
      {!hasContent && !multipleChoice.length && !essay.length && !attachments.length && (
        <p className="text-sm text-gray-500">Đề chưa có nội dung.</p>
      )}
    </div>
  );
}

export default function ExamInlinePreview({ examId, courseId, classId, isAdmin }) {
  const [paper, setPaper] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const endpoint = isAdmin ? `/exams/${examId}` : `/exams/student/${examId}`;
    const params = isAdmin ? undefined : { courseId, classId, preview: true };
    api.get(endpoint, { params, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setPaper(data); })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.response?.data?.message || 'Không tải được nội dung đề.');
      });
    return () => controller.abort();
  }, [examId, courseId, classId, isAdmin]);

  if (error) return <p role="alert" className="text-sm text-red-600">{error}</p>;
  if (!paper) return <p role="status" className="text-sm text-gray-500">Đang tải nội dung đề…</p>;
  return <ExamQuestionBody paper={paper} />;
}
