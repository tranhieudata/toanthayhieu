import { useEffect, useRef, useState } from 'react';
import { FiDownload, FiPrinter, FiX } from 'react-icons/fi';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import api, { getUploadUrl } from '../api/axios';

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function hasMeaningfulHtml(html) {
  if (!html) return false;
  const text = String(html)
    .replace(/<br\s*\/?>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  return Boolean(text || /<(img|iframe|table|span|math)\b/i.test(html));
}

function renderStoredExamContentHtml(content) {
  if (typeof document === 'undefined') return content || '';
  const wrapper = document.createElement('div');
  wrapper.innerHTML = content || '';

  wrapper.querySelectorAll('.ql-formula').forEach(span => {
    const formula = span.getAttribute('data-value') || span.textContent;
    if (!formula) return;
    try {
      span.outerHTML = katex.renderToString(formula.trim(), { throwOnError: false });
    } catch {}
  });

  const walker = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      let el = node.parentElement;
      while (el && el !== wrapper) {
        if (
          el.classList.contains('katex') ||
          el.classList.contains('katex-display') ||
          ['CODE', 'PRE'].includes(el.tagName)
        ) {
          return NodeFilter.FILTER_REJECT;
        }
        el = el.parentElement;
      }
      return /\$|\\\(|\\\[/.test(node.textContent) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });

  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) textNodes.push(node);
  textNodes.forEach(textNode => {
    const rendered = renderMathHtml(textNode.textContent);
    if (rendered === escapeHtml(textNode.textContent)) return;
    const span = document.createElement('span');
    span.innerHTML = rendered;
    textNode.parentNode.replaceChild(span, textNode);
  });

  return wrapper.innerHTML;
}

function pointText(value) {
  return Number(value || 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
}

function getPaperLevels(paper) {
  return (paper?.cognitiveLevels?.length ? paper.cognitiveLevels : [
    { key: 'NB', name: 'Nhận biết' },
    { key: 'TH', name: 'Thông hiểu' },
    { key: 'VD', name: 'Vận dụng' },
    { key: 'VDC', name: 'Vận dụng cao' },
  ]).map((level, index) => ({
    key: level.key || level.name || `L${index + 1}`,
    name: level.name || level.key || `Mức ${index + 1}`,
  }));
}

function renderMathText(text) {
  const source = String(text || '');
  const parts = source.split(/(\\\(.+?\\\)|\\\[.+?\\\]|\$\$.+?\$\$|\$.+?\$)/g);
  return parts.map((part, idx) => {
    const display = part.startsWith('$$') && part.endsWith('$$');
    const displayBracket = part.startsWith('\\[') && part.endsWith('\\]');
    const inlineParen = part.startsWith('\\(') && part.endsWith('\\)');
    const inlineDollar = part.startsWith('$') && part.endsWith('$') && !display;
    if (!display && !displayBracket && !inlineParen && !inlineDollar) return <span key={idx}>{part}</span>;
    const tex = (display || displayBracket || inlineParen) ? part.slice(2, -2) : part.slice(1, -1);
    try {
      return <span key={idx} dangerouslySetInnerHTML={{ __html: katex.renderToString(tex, { displayMode: display || displayBracket, throwOnError: false }) }} />;
    } catch {
      return <span key={idx}>{part}</span>;
    }
  });
}

function renderMathHtml(text) {
  const source = String(text || '');
  const parts = source.split(/(\\\(.+?\\\)|\\\[.+?\\\]|\$\$.+?\$\$|\$.+?\$)/g);
  return parts.map((part) => {
    const display = part.startsWith('$$') && part.endsWith('$$');
    const displayBracket = part.startsWith('\\[') && part.endsWith('\\]');
    const inlineParen = part.startsWith('\\(') && part.endsWith('\\)');
    const inlineDollar = part.startsWith('$') && part.endsWith('$') && !display;
    if (!display && !displayBracket && !inlineParen && !inlineDollar) return escapeHtml(part);
    const tex = (display || displayBracket || inlineParen) ? part.slice(2, -2) : part.slice(1, -1);
    try {
      return katex.renderToString(tex, { displayMode: display || displayBracket, throwOnError: false });
    } catch {
      return escapeHtml(part);
    }
  }).join('');
}

function hasExamPackageQuestions(paper) {
  return Boolean(
    (paper?.questions?.multipleChoice || []).length ||
    (paper?.questions?.essay || []).length
  );
}

function buildPrintableExamHtml(paper) {
  const mc = paper.questions?.multipleChoice || [];
  const essay = paper.questions?.essay || [];
  return `
    <section class="header">
      <p><strong>${escapeHtml(paper.meta?.schoolName)}</strong></p>
      <h2>${escapeHtml(paper.meta?.examName || paper.title || 'ĐỀ KIỂM TRA')}</h2>
      <p>Năm học: ${escapeHtml(paper.meta?.schoolYear)} - Môn Toán - Lớp ${escapeHtml(paper.meta?.grade)}</p>
      ${paper.meta?.duration ? `<p>Thời gian: ${escapeHtml(paper.meta.duration)} phút</p>` : ''}
    </section>
    <section>
      <h3>I. Phần trắc nghiệm (${escapeHtml(paper.meta?.mcPoints)} điểm)</h3>
      ${mc.map(q => `
        <div class="question">
          <p><strong>Câu ${escapeHtml(q.number)}.</strong> ${renderMathHtml(q.question)}</p>
          <div class="options">
            ${['A', 'B', 'C', 'D'].map(opt => `<p>${opt}. ${renderMathHtml(q.options?.[opt])}</p>`).join('')}
          </div>
        </div>
      `).join('')}
    </section>
    <section>
      <h3>II. Phần tự luận (${escapeHtml(paper.meta?.essayPoints)} điểm)</h3>
      ${essay.map((q, index) => `
        <p class="question"><strong>Bài ${index + 1}. (${pointText(q.points)} điểm)</strong> ${renderMathHtml(q.question)}</p>
      `).join('')}
    </section>
  `;
}

function printExamContent(exam) {
  const examHtml = hasExamPackageQuestions(exam.examPackage)
    ? buildPrintableExamHtml(exam.examPackage)
    : hasMeaningfulHtml(exam.content)
      ? renderStoredExamContentHtml(exam.content)
      : '';
  const solutionHtml = hasMeaningfulHtml(exam.solutionContent)
    ? `<section class="solution-content"><h3>Lời giải / đáp án</h3>${renderStoredExamContentHtml(exam.solutionContent)}</section>`
    : '';
  const html = [examHtml, solutionHtml].filter(Boolean).join('');
  if (!html) return toast.error('Đề này chưa có nội dung để in');
  const inheritedStyles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map(node => node.outerHTML)
    .join('\n');
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  iframe.contentDocument.write(`
    <html>
      <head>
        <title>${escapeHtml(exam.title)}</title>
        ${inheritedStyles}
        <style>
          @page { margin: 18mm 14mm 14mm; }
          body { font-family: "Times New Roman", serif; font-size: 13pt; line-height: 1.45; color: #111; }
          .header { text-align: center; border-bottom: 1px solid #ddd; padding-bottom: 12px; margin-bottom: 18px; }
          .header h2 { font-size: 16pt; margin: 8px 0; }
          h3 { font-size: 13pt; margin: 16px 0 8px; }
          .question { margin: 0 0 10px; break-inside: avoid; }
          .options { display: grid; grid-template-columns: 1fr 1fr; column-gap: 32px; font-size: 12pt; }
          .options p { margin: 2px 0; }
          .katex { font-size: 1em; }
        </style>
      </head>
      <body><div class="exam-content">${html}</div></body>
    </html>
  `);
  iframe.contentDocument.close();
  iframe.onload = () => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    setTimeout(() => iframe.remove(), 500);
  };
}

function PaperPreview({ paper }) {
  const levels = getPaperLevels(paper);
  return (
    <div className="space-y-8 font-serif text-[15px] leading-7 text-gray-900">
      <section className="text-center border-b pb-4">
        <p className="font-bold">{paper.meta?.schoolName}</p>
        <h2 className="mt-2 text-xl font-bold">{paper.meta?.examName}</h2>
        <p>Năm học: {paper.meta?.schoolYear} - Môn Toán - Lớp {paper.meta?.grade}</p>
        {paper.meta?.duration && <p>Thời gian: {paper.meta.duration} phút</p>}
      </section>

      <section>
        <h3 className="font-bold mb-2">Ma trận đề kiểm tra</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full border text-xs font-sans">
            <thead className="bg-blue-50">
              <tr>
                <th className="border px-2 py-1">Chủ đề</th>
                <th className="border px-2 py-1">Nội dung</th>
                {levels.map(level => <th key={`tn-${level.key}`} className="border px-2 py-1">TN {level.name}</th>)}
                {levels.map(level => <th key={`tl-${level.key}`} className="border px-2 py-1">TL {level.name}</th>)}
                <th className="border px-2 py-1">Tổng câu</th>
                <th className="border px-2 py-1">Tổng điểm</th>
                <th className="border px-2 py-1">%</th>
              </tr>
            </thead>
            <tbody>
              {(paper.matrix || []).map((row, index) => (
                <tr key={`${row.unit}-${index}`}>
                  <td className="border px-2 py-1">{row.topic}</td>
                  <td className="border px-2 py-1">{row.unit}</td>
                  {levels.map(level => <td key={`tn-${level.key}`} className="border px-2 py-1 text-center">{row.tn?.[level.key]?.count || 0} ({pointText(row.tn?.[level.key]?.points || 0)}đ)</td>)}
                  {levels.map(level => <td key={`tl-${level.key}`} className="border px-2 py-1 text-center">{row.tl?.[level.key]?.count || 0} ({pointText(row.tl?.[level.key]?.points || 0)}đ)</td>)}
                  <td className="border px-2 py-1 text-center">{row.totalQuestions || 0}</td>
                  <td className="border px-2 py-1 text-center">{pointText(row.totalPoints || 0)}đ</td>
                  <td className="border px-2 py-1 text-center">{pointText(row.ratio || 0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h3 className="font-bold mb-2">Bản đặc tả đề kiểm tra</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full border text-xs font-sans">
            <thead className="bg-emerald-50">
              <tr>
                <th className="border px-2 py-1">Nội dung</th>
                <th className="border px-2 py-1">Yêu cầu cần đạt</th>
                {levels.map(level => <th key={`spec-tn-${level.key}`} className="border px-2 py-1">TN {level.name}</th>)}
                {levels.map(level => <th key={`spec-tl-${level.key}`} className="border px-2 py-1">TL {level.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {(paper.specification || []).map((row, index) => (
                <tr key={`${row.unit}-${index}`}>
                  <td className="border px-2 py-1">{row.unit}</td>
                  <td className="border px-2 py-1">{row.requirement}</td>
                  {levels.map(level => <td key={`spec-tn-${level.key}`} className="border px-2 py-1 text-center">{row.tn?.[level.key]?.count ?? row.tn?.[level.key] ?? 0}</td>)}
                  {levels.map(level => <td key={`spec-tl-${level.key}`} className="border px-2 py-1 text-center">{row.tl?.[level.key]?.count ?? row.tl?.[level.key] ?? 0}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h3 className="font-bold mb-2">I. Phần trắc nghiệm ({paper.meta?.mcPoints} điểm)</h3>
        <div className="space-y-3">
          {(paper.questions?.multipleChoice || []).map(q => (
            <div key={q.number}>
              <p><strong>Câu {q.number}.</strong> {renderMathText(q.question)}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 text-sm">
                {['A', 'B', 'C', 'D'].map(opt => <p key={opt}>{opt}. {renderMathText(q.options?.[opt])}</p>)}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className="font-bold mb-2">II. Phần tự luận ({paper.meta?.essayPoints} điểm)</h3>
        <div className="space-y-3">
          {(paper.questions?.essay || []).map((q, index) => (
            <p key={q.number}><strong>Bài {index + 1}. ({pointText(q.points)} điểm)</strong> {renderMathText(q.question)}</p>
          ))}
        </div>
      </section>

      <section className="border-t pt-4">
        <h3 className="font-bold mb-2">Đáp án và hướng dẫn chấm</h3>
        <p><strong>Trắc nghiệm:</strong> {(paper.questions?.multipleChoice || []).map(q => `${q.number}${q.answer}`).join(' - ')}</p>
        {(paper.questions?.multipleChoice || []).some(q => q.explanation) && (
          <div className="mt-3 space-y-2">
            {(paper.questions?.multipleChoice || []).filter(q => q.explanation).map((q, index) => (
              <div key={q.number || index}>
                <p className="font-bold">Câu {q.number || index + 1}</p>
                <p>{renderMathText(q.explanation)}</p>
              </div>
            ))}
          </div>
        )}
        <div className="mt-3 space-y-2">
          {(paper.questions?.essay || []).map((q, index) => (
            <div key={q.number}>
              <p className="font-bold">Bài {index + 1}. ({pointText(q.points)} điểm)</p>
              <p>{renderMathText(q.solution)}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

async function downloadWord(exam) {
  if (!exam?.examPackage) {
    return toast.error('Đề này chưa có gói Word từ tab soạn đề AI');
  }
  try {
    const res = await api.post('/exams/paper/export', { paper: exam.examPackage }, { responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([res.data], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${exam.title || 'de-kiem-tra'}.docx`;
    link.click();
    URL.revokeObjectURL(url);
  } catch {
    toast.error('Không tải được file Word');
  }
}

export default function AdminExamPreview({ examId, title, onClose }) {
  const dialog = useRef(null);
  const [previewExam, setPreviewExam] = useState(null);
  const [error, setError] = useState(false);
  const previewLoading = !previewExam && !error;

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    const controller = new AbortController();
    const { signal } = controller;
    api.get(`/exams/${examId}`, { signal })
      .then(({ data }) => { if (!signal.aborted) setPreviewExam(data); })
      .catch(() => { if (!signal.aborted) setError(true); });
    return () => {
      controller.abort();
      element.close();
    };
  }, [examId]);

  return (
    <dialog ref={dialog} aria-labelledby="admin-exam-preview-title"
      className="m-auto w-11/12 max-w-5xl overflow-hidden rounded-xl bg-white p-0 shadow-xl backdrop:bg-black/50"
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="flex max-h-[90dvh] flex-col">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-gray-200 p-3 sm:p-4">
          <div className="min-w-0">
            <h2 id="admin-exam-preview-title" className="font-semibold text-gray-900 break-words">
              {previewExam?.title || title || 'Xem đề'}
            </h2>
            {previewExam?.examPackage?.meta && (
              <p className="text-xs text-gray-500 mt-0.5">
                Lớp {previewExam.examPackage.meta.grade} · {previewExam.examPackage.meta.schoolYear} · {previewExam.examPackage.meta.duration} phút
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => previewExam && printExamContent(previewExam)}
              disabled={!previewExam}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-50 text-sm"
            >
              <FiPrinter size={15} /> In
            </button>
            <button
              onClick={() => downloadWord(previewExam)}
              disabled={!previewExam}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 text-sm"
            >
              <FiDownload size={15} /> Word
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-gray-500 hover:bg-gray-100"
              aria-label="Đóng"
              title="Đóng"
            >
              <FiX size={18} />
            </button>
          </div>
        </div>
        <div className="min-h-0 overflow-y-auto p-4 sm:p-5">
          {previewLoading ? (
            <div role="status" className="py-12 text-center text-sm text-gray-500">Đang tải đề…</div>
          ) : error ? (
            <p role="alert" className="py-12 text-center text-sm text-red-600">Không tải được đề.</p>
          ) : hasExamPackageQuestions(previewExam?.examPackage) || hasMeaningfulHtml(previewExam?.content) || hasMeaningfulHtml(previewExam?.solutionContent) || previewExam?.pdfAttachments?.length ? (
            <div className="space-y-5">
              {previewExam?.pdfAttachments?.length > 0 && (
                <div className="rounded-lg border border-blue-100 bg-blue-50 p-3">
                  <p className="mb-2 text-sm font-semibold text-blue-900">File PDF đề bài</p>
                  <div className="space-y-2">
                    {previewExam.pdfAttachments.map((file, index) => (
                      <a
                        key={`${file.url}-${index}`}
                        href={getUploadUrl(file.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 text-sm text-blue-700 hover:underline"
                      >
                        <FiDownload size={14} />
                        {file.filename || `De bai ${index + 1}.pdf`}
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {hasExamPackageQuestions(previewExam?.examPackage) ? (
                <PaperPreview paper={previewExam.examPackage} />
              ) : hasMeaningfulHtml(previewExam?.content) ? (
                <div
                  className="exam-content prose max-w-none overflow-x-auto"
                  dangerouslySetInnerHTML={{ __html: renderStoredExamContentHtml(previewExam.content) }}
                />
              ) : null}
              {hasMeaningfulHtml(previewExam?.solutionContent) && (
                <section className="mt-8 border-t border-emerald-100 pt-5">
                  <h3 className="mb-3 font-semibold text-emerald-700">Lời giải / đáp án cho admin</h3>
                  <div
                    className="exam-content prose max-w-none overflow-x-auto rounded-lg border border-emerald-100 bg-emerald-50/40 p-4"
                    dangerouslySetInnerHTML={{ __html: renderStoredExamContentHtml(previewExam.solutionContent) }}
                  />
                </section>
              )}
            </div>
          ) : (
            <div className="text-center text-gray-400 py-12">
              Đề này chưa có nội dung để hiển thị.
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
