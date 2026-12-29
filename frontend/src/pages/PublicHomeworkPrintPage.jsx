import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getAuthToken } from '../utils/authSession';
import api, { getUploadUrl } from '../api/axios';
import { FiDownload, FiFileText, FiPrinter } from 'react-icons/fi';
import InkBoard from '../components/ink/InkBoard';
import '../styles/print-page.css';
import katex from 'katex';
import 'katex/dist/katex.min.css';

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function hasHtml(value) {
  return /<\/?[a-z][\s\S]*>/i.test(String(value || ''));
}

function renderMathHtml(value) {
  const source = String(value || '');
  const parts = source.split(/(\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
  return parts.map((part) => {
    const displayDollar = part.startsWith('$$') && part.endsWith('$$');
    const displayBracket = part.startsWith('\\[') && part.endsWith('\\]');
    const inlineParen = part.startsWith('\\(') && part.endsWith('\\)');
    const inlineDollar = part.startsWith('$') && part.endsWith('$') && !displayDollar;
    if (!displayDollar && !displayBracket && !inlineParen && !inlineDollar) return escapeHtml(part);

    const tex = (displayDollar || displayBracket || inlineParen) ? part.slice(2, -2) : part.slice(1, -1);
    try {
      return katex.renderToString(tex.trim(), {
        displayMode: displayDollar || displayBracket,
        throwOnError: false,
      });
    } catch {
      return escapeHtml(part);
    }
  }).join('');
}

function renderStoredHtmlWithMath(html) {
  if (!html || typeof document === 'undefined') return html || '';
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;

  wrapper.querySelectorAll('.ql-formula').forEach((span) => {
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
          ['CODE', 'PRE', 'SCRIPT', 'STYLE'].includes(el.tagName)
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
  textNodes.forEach((textNode) => {
    const span = document.createElement('span');
    span.innerHTML = renderMathHtml(textNode.textContent);
    textNode.parentNode.replaceChild(span, textNode);
  });

  return wrapper.innerHTML;
}

function examPackageHtml(paper) {
  if (!paper) return '';
  const mc = paper.questions?.multipleChoice || [];
  const essay = paper.questions?.essay || [];
  return `
    ${paper.title ? `<h2>${escapeHtml(paper.title)}</h2>` : ''}
    ${mc.length ? '<h3>I. Phần trắc nghiệm</h3>' : ''}
    ${mc.map((q, index) => `
      <div class="print-question">
        <p><strong>Câu ${escapeHtml(q.number || index + 1)}.</strong> ${renderMathHtml(q.question)}</p>
        <div class="print-options">
          ${['A', 'B', 'C', 'D'].map((key) => `<p>${key}. ${renderMathHtml(q.options?.[key])}</p>`).join('')}
        </div>
      </div>
    `).join('')}
    ${essay.length ? '<h3>II. Phần tự luận</h3>' : ''}
    ${essay.map((q, index) => `
      <div class="print-question">
        <p><strong>Bài ${index + 1}.</strong> ${renderMathHtml(q.question)}</p>
      </div>
    `).join('')}
  `;
}

function hasExamPackageQuestions(paper) {
  return Boolean(
    (paper?.questions?.multipleChoice || []).length ||
    (paper?.questions?.essay || []).length
  );
}

function homeworkContentHtml(homework) {
  if (hasExamPackageQuestions(homework?.examPackage)) return examPackageHtml(homework.examPackage);
  if (hasHtml(homework?.description)) return renderStoredHtmlWithMath(homework.description);
  // One paragraph per question, so that room and figures can be added below each of them.
  return (homework?.description || '').split(/\n+(?=\s*(?:câu|bài)\s*\d+)/i)
    .map((part) => `<p>${renderMathHtml(part.trim()).replace(/\n/g, '<br />')}</p>`).join('');
}

function answerContentHtml(homework) {
  const parts = [];
  if (homework?.adminSolutionContent?.trim()) {
    parts.push(
      hasHtml(homework.adminSolutionContent)
        ? renderStoredHtmlWithMath(homework.adminSolutionContent)
        : renderMathHtml(homework.adminSolutionContent).replace(/\n/g, '<br />')
    );
  }
  if (homework?.adminAnswerKey?.trim()) {
    parts.push(
      hasHtml(homework.adminAnswerKey)
        ? renderStoredHtmlWithMath(homework.adminAnswerKey)
        : renderMathHtml(homework.adminAnswerKey).replace(/\n/g, '<br />')
    );
  }
  return parts.join('<hr class="answer-divider" />');
}

function hasAdminAnswers(homework) {
  return Boolean(
    homework?.canViewAnswers &&
    (
      homework.adminSolutionContent?.trim() ||
      homework.adminAnswerKey?.trim() ||
      homework.solutionImages?.length ||
      homework.solutionPdfAttachments?.length
    )
  );
}

export default function PublicHomeworkPrintPage({ source = 'homework' }) {
  const { token } = useParams();
  return <PrintDocument key={`${source}:${token}`} source={source} token={token} />;
}

function PrintDocument({ source, token }) {
  const [showAnswers, setShowAnswers] = useState(source !== 'exam');
  const [homework, setHomework] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    const endpoint = `/${source === 'exam' ? 'exams' : 'homeworks'}/public-print/${token}`;
    setLoading(true);
    setError('');
    setHomework(null);
    api.get(endpoint)
      .then(async (res) => {
        let nextHomework = res.data;
        if (getAuthToken()) {
          const answersRes = await api.get(`${endpoint}/answers`, {
            validateStatus: status => status < 500,
          });
          if (answersRes.status === 200) {
            nextHomework = { ...nextHomework, ...answersRes.data };
          }
        }
        setHomework(nextHomework);
      })
      .catch((err) => setError(err.response?.data?.message || 'Link bài tập không tồn tại'))
      .finally(() => setLoading(false));
  }, [token, source]);

  useEffect(() => {
    const handleAfterPrint = () => setIsPrinting(false);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  const handlePrint = () => {
    setIsPrinting(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.print();
        window.setTimeout(() => setIsPrinting(false), 800);
      });
    });
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-blue-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="max-w-md rounded-lg border border-red-100 bg-white p-6 text-center shadow-sm">
          <p className="font-semibold text-red-600">{error}</p>
        </div>
      </div>
    );
  }

  const canShowAnswers = hasAdminAnswers(homework);
  return (
    <InkBoard storageKey={`print-ink:${source}:${token}`} className="print-shell min-h-screen bg-gray-50 px-4 py-8"
      pageClassName="print-page mx-auto max-w-3xl rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
      frame={page => <main>
        {source === 'exam' && canShowAnswers && (
          <div className="mx-auto mb-3 flex max-w-3xl justify-end print:hidden">
            <button type="button" className="btn-secondary" aria-expanded={showAnswers}
              onClick={() => setShowAnswers(visible => !visible)}>
              {showAnswers ? 'Ẩn đáp án và lời giải' : 'Hiện đáp án và lời giải'}
            </button>
          </div>
        )}
        {page}
      </main>}
      isPrinting={isPrinting} onPrint={handlePrint} canRedraw={Boolean(homework.canViewAnswers)}>
        <div data-print-header className="relative border-b border-gray-200 pb-5">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-blue-50 text-blue-600 screen-only">
            <FiFileText size={22} />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <h1 className="text-2xl font-bold text-gray-900">{homework.title}</h1>
          </div>
          <div className="mt-2 space-y-1 text-sm text-gray-500">
            <p>Toán Thầy Hiếu - Học Là Hiểu - 038.2468.988</p>
            {homework.class?.name && <p>Lớp: {homework.class.name}</p>}
            {homework.lesson?.title && <p>Bài học: {homework.lesson.title}</p>}
          </div>
        </div>

        <section className="print-content pt-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-gray-900 screen-only">
            <FiPrinter className="text-red-500" /> Nội dung bài tập
          </h2>
          <div
            data-ink-content className="exam-content prose max-w-none overflow-x-auto rounded-lg border border-gray-100 bg-white p-4 text-gray-900"
            dangerouslySetInnerHTML={{ __html: homeworkContentHtml(homework) }}
          />
        </section>

        {canShowAnswers && showAnswers && (
          <section className="answer-content pt-5">
            <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="flex items-center gap-2 font-semibold text-emerald-800">
                <FiFileText className="text-emerald-600" /> Đáp án / lời giải
              </h2>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 screen-only">
                Chỉ admin nhìn thấy
              </span>
            </div>
            {(homework.adminSolutionContent?.trim() || homework.adminAnswerKey?.trim()) && (
              <div
                data-ink-content className="exam-content prose max-w-none overflow-x-auto rounded-lg border border-emerald-100 bg-emerald-50/40 p-4 text-gray-900"
                dangerouslySetInnerHTML={{ __html: answerContentHtml(homework) }}
              />
            )}
            {homework.solutionImages?.length > 0 && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 print:grid-cols-1">
                {homework.solutionImages.map((img, index) => (
                  <a
                    key={`${img.url}-${index}`}
                    href={getUploadUrl(img.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block overflow-hidden rounded-lg border border-emerald-100 bg-white p-2 hover:bg-emerald-50"
                  >
                    <img src={getUploadUrl(img.url)} alt={`Đáp án ${index + 1}`} className="w-full rounded object-contain" />
                  </a>
                ))}
              </div>
            )}
            {homework.solutionPdfAttachments?.length > 0 && (
              <div className="mt-4 space-y-3 screen-only">
                {homework.solutionPdfAttachments.map((file, index) => (
                  <a
                    key={`${file.url}-${index}`}
                    href={getUploadUrl(file.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 rounded-lg border border-emerald-100 bg-emerald-50 px-4 py-3 text-emerald-700 hover:bg-emerald-100"
                  >
                    <span className="min-w-0 truncate">{file.filename || `Đáp án ${index + 1}.pdf`}</span>
                    <FiDownload className="shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="pt-5 screen-only">
          {homework.pdfAttachments?.length ? (
            <>
              <h2 className="mb-3 flex items-center gap-2 font-semibold text-gray-900">
                <FiDownload className="text-blue-600" /> File PDF đính kèm
              </h2>
              <div className="space-y-3">
                {homework.pdfAttachments.map((file, index) => (
                  <a
                    key={`${file.url}-${index}`}
                    href={getUploadUrl(file.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-blue-700 hover:bg-blue-100"
                  >
                    <span className="min-w-0 truncate">{file.filename || `Bai tap ${index + 1}.pdf`}</span>
                    <FiDownload className="shrink-0" />
                  </a>
                ))}
              </div>
            </>
          ) : null}
        </section>
    </InkBoard>
  );
}
