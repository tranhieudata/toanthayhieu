import { useMemo, useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSearchParams } from 'react-router-dom';
import { useCommunity } from '../context/CommunityContext';
import api, { getUploadUrl } from '../api/axios';
import toast from 'react-hot-toast';
import Navbar from '../components/Navbar';
import { useTheme } from '../context/ThemeContext';
import { StudyPageHeading, StudyEmptyState } from '../components/StudyPageHeading';
import { FiUpload, FiX, FiCheck, FiClock, FiBook, FiEye, FiEdit2, FiTrendingUp, FiTrendingDown, FiMinus, FiBarChart2, FiHelpCircle, FiDownload } from 'react-icons/fi';
import { compressImageFile } from '../utils/imageCompression';
import katex from 'katex';
import 'katex/dist/katex.min.css';

const HOMEWORKS_PER_PAGE = 10;

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMathInText(text, ownerDoc) {
  const mathPattern = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g;
  const fragment = ownerDoc.createDocumentFragment();
  let cursor = 0;

  String(text || '').replace(mathPattern, (match, _full, offset) => {
    if (offset > cursor) fragment.appendChild(ownerDoc.createTextNode(text.slice(cursor, offset)));

    let tex = match;
    let displayMode = false;
    if (match.startsWith('$$') && match.endsWith('$$')) {
      tex = match.slice(2, -2);
      displayMode = true;
    } else if (match.startsWith('\\[') && match.endsWith('\\]')) {
      tex = match.slice(2, -2);
      displayMode = true;
    } else if (match.startsWith('\\(') && match.endsWith('\\)')) {
      tex = match.slice(2, -2);
    } else if (match.startsWith('$') && match.endsWith('$')) {
      tex = match.slice(1, -1);
    }

    const span = ownerDoc.createElement('span');
    try {
      span.innerHTML = katex.renderToString(tex.trim(), { displayMode, throwOnError: false });
    } catch {
      span.textContent = match;
    }
    fragment.appendChild(span);
    cursor = offset + match.length;
    return match;
  });

  if (cursor < text.length) fragment.appendChild(ownerDoc.createTextNode(text.slice(cursor)));
  return fragment;
}

function renderLatexContent(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';

  const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
  const html = looksLikeHtml
    ? raw
    : escapeHtml(raw).replace(/\r\n/g, '\n').replace(/\n/g, '<br />');

  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const body = doc.body;
    const ownerDoc = body.ownerDocument;

    body.querySelectorAll('script, style').forEach(el => el.remove());
    body.querySelectorAll('*').forEach(el => {
      [...el.attributes].forEach(attr => {
        if (/^on/i.test(attr.name) || attr.name === 'style') el.removeAttribute(attr.name);
      });
    });

    body.querySelectorAll('.ql-formula').forEach(span => {
      const formula = span.getAttribute('data-value') || span.textContent;
      if (!formula) return;
      try {
        span.innerHTML = katex.renderToString(formula.trim(), { throwOnError: false });
      } catch {
        span.textContent = formula;
      }
    });

    const walker = ownerDoc.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        let el = node.parentElement;
        while (el && el !== body) {
          if (el.classList.contains('ql-formula') || el.classList.contains('katex') || el.classList.contains('katex-display')) {
            return NodeFilter.FILTER_REJECT;
          }
          el = el.parentElement;
        }
        return /(\$|\\\(|\\\[)/.test(node.textContent) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });

    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) textNodes.push(node);
    textNodes.forEach(textNode => {
      textNode.parentNode.replaceChild(renderMathInText(textNode.textContent, ownerDoc), textNode);
    });

    return body.innerHTML;
  } catch {
    return escapeHtml(raw).replace(/\r\n/g, '\n').replace(/\n/g, '<br />');
  }
}

function HomeworkScoreChart({ data }) {
  const [hovered, setHovered] = useState(null);
  const W = 640;
  const H = 230;
  const pL = 42;
  const pR = 18;
  const pT = 26;
  const pB = 48;
  const cW = W - pL - pR;
  const cH = H - pT - pB;
  const grid = [0, 2.5, 5, 7.5, 10];
  const n = data.length;
  const getX = (i) => n > 1 ? pL + (i / (n - 1)) * cW : pL + cW / 2;
  const getY = (score) => pT + cH - (score / 10) * cH;
  const fmtDate = (date) => new Date(date).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  const scoreColor = (score) => score >= 8 ? '#16a34a' : score >= 6.5 ? '#2563eb' : score >= 5 ? '#f59e0b' : '#ef4444';

  const points = data.map((item, index) => ({ x: getX(index), y: getY(item.score10) }));
  const linePath = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
  const areaPath = n > 1
    ? `${linePath} L ${points[n - 1].x.toFixed(1)} ${(pT + cH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(pT + cH).toFixed(1)} Z`
    : '';

  if (n === 0) {
    return (
      <div className="h-36 flex flex-col items-center justify-center gap-2 text-sm text-gray-400">
        <FiBarChart2 size={30} className="text-gray-300" />
        Chưa có bài tập nào được chấm điểm để vẽ biểu đồ
      </div>
    );
  }

  return (
    <div className="relative w-full overflow-visible">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full block">
        <defs>
          <linearGradient id="homeworkScoreFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.02" />
          </linearGradient>
          <filter id="homeworkScoreShadow">
            <feDropShadow dx="0" dy="2" stdDeviation="2" floodOpacity="0.18" />
          </filter>
        </defs>

        {grid.map(value => (
          <g key={value}>
            <line
              x1={pL}
              y1={getY(value)}
              x2={W - pR}
              y2={getY(value)}
              stroke={value === 0 ? '#d1d5db' : '#edf2f7'}
              strokeWidth={value === 0 ? 1.5 : 1}
            />
            <text x={pL - 7} y={getY(value) + 4} textAnchor="end" fontSize="10" fill="#9ca3af">
              {value}
            </text>
          </g>
        ))}

        {n > 1 && <path d={areaPath} fill="url(#homeworkScoreFill)" />}
        {n > 1 && <path d={linePath} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}

        {data.map((item, index) => {
          const point = points[index];
          const color = scoreColor(item.score10);
          const isHovered = hovered === index;
          const ttW = 170;
          const ttH = 58;
          let tx = point.x - ttW / 2;
          if (tx < pL) tx = pL;
          if (tx + ttW > W - pR) tx = W - pR - ttW;
          const ty = point.y - ttH - 12 < pT ? point.y + 14 : point.y - ttH - 12;

          return (
            <g
              key={item.id}
              onMouseEnter={() => setHovered(index)}
              onMouseLeave={() => setHovered(null)}
              className="cursor-pointer"
            >
              <circle cx={point.x} cy={point.y} r={16} fill="transparent" />
              <circle
                cx={point.x}
                cy={point.y}
                r={isHovered ? 7 : 5}
                fill="white"
                stroke={color}
                strokeWidth="2.5"
                filter={isHovered ? 'url(#homeworkScoreShadow)' : undefined}
              />
              <text x={point.x} y={point.y - 10} textAnchor="middle" fontSize="10" fontWeight="700" fill={color}>
                {item.score10}/10
              </text>
              <text x={point.x} y={H - 10} textAnchor="middle" fontSize="10" fill="#9ca3af">
                {fmtDate(item.date)}
              </text>

              {isHovered && (
                <g>
                  <rect x={tx} y={ty} width={ttW} height={ttH} rx="6" fill="white" stroke="#e5e7eb" filter="url(#homeworkScoreShadow)" />
                  <text x={tx + ttW / 2} y={ty + 17} textAnchor="middle" fontSize="11" fontWeight="700" fill={color}>
                    {item.score}/{item.maxScore} điểm
                  </text>
                  <text x={tx + ttW / 2} y={ty + 33} textAnchor="middle" fontSize="10" fill="#6b7280">
                    {item.title.length > 24 ? `${item.title.slice(0, 22)}...` : item.title}
                  </text>
                  <text x={tx + ttW / 2} y={ty + 48} textAnchor="middle" fontSize="9.5" fill="#9ca3af">
                    {new Date(item.date).toLocaleDateString('vi-VN')}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function StudentHomeworkPage() {
  const { theme } = useTheme();
  const [params, setParams] = useSearchParams();
  const { refreshAccess } = useCommunity();
  const { user } = useAuth();
  const [homeworks, setHomeworks] = useState([]);
  const [submissions, setSubmissions] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [expandedHw, setExpandedHw] = useState(() => params.get('homework'));
  const [uploadingImages, setUploadingImages] = useState({});
  const [drafts, setDrafts] = useState({});
  const [previewImage, setPreviewImage] = useState(null);

  const totalPages = Math.max(1, Math.ceil(homeworks.length / HOMEWORKS_PER_PAGE));
  const linkedHomeworkId = params.get('homework');
  const linkedHomeworkIndex = homeworks.findIndex(hw => hw._id === linkedHomeworkId);
  const requestedPage = Number(params.get('page'));
  const currentPage = Math.min(totalPages, linkedHomeworkIndex >= 0
    ? Math.floor(linkedHomeworkIndex / HOMEWORKS_PER_PAGE) + 1
    : Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1);
  const pageStart = (currentPage - 1) * HOMEWORKS_PER_PAGE;
  const visibleHomeworks = homeworks.slice(pageStart, pageStart + HOMEWORKS_PER_PAGE);

  useEffect(() => {
    if (!linkedHomeworkId || loading) return;
    setExpandedHw(linkedHomeworkId);
    const frame = requestAnimationFrame(() => document.getElementById('task-' + linkedHomeworkId)?.scrollIntoView({block:'start'}));
    return () => cancelAnimationFrame(frame);
  }, [linkedHomeworkId, loading]);

  const changePage = (page) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set('page', String(Math.max(1, Math.min(totalPages, page))));
    nextParams.delete('homework');
    setParams(nextParams);
    setExpandedHw(null);
    window.requestAnimationFrame(() => {
      document.getElementById('homework-list')?.scrollIntoView({ block: 'start' });
    });
  };

  const scoreChartData = useMemo(() => {
    return homeworks
      .map((hw) => {
        const sub = submissions[hw._id];
        const score = Number(sub?.score);
        const maxScore = Number(sub?.maxScore || hw.maxScore || 10);
        if (sub?.status !== 'graded' || !Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0) {
          return null;
        }

        const date = sub.gradedAt || sub.updatedAt || sub.submittedAt || hw.createdAt;
        return {
          id: hw._id,
          title: hw.title,
          date,
          score,
          maxScore,
          score10: Math.round((score / maxScore) * 100) / 10,
        };
      })
      .filter(Boolean)
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }, [homeworks, submissions]);

  const scoreSummary = useMemo(() => {
    if (scoreChartData.length === 0) {
      return {
        avg: 0,
        latest: null,
        trend: 'empty',
        text: 'Chưa có dữ liệu',
        note: 'Khi có bài đã chấm, biểu đồ sẽ thể hiện điểm theo thời gian.',
        color: 'text-gray-600',
        bg: 'bg-gray-100',
        icon: FiBarChart2,
      };
    }

    const avg = scoreChartData.reduce((sum, item) => sum + item.score10, 0) / scoreChartData.length;
    const latest = scoreChartData[scoreChartData.length - 1];
    const previous = scoreChartData[scoreChartData.length - 2];
    const delta = previous ? latest.score10 - previous.score10 : 0;

    if (!previous || Math.abs(delta) < 0.3) {
      return {
        avg,
        latest,
        trend: 'stable',
        text: 'Đang ổn định',
        note: previous ? 'Điểm gần đây không thay đổi nhiều so với bài trước.' : 'Cần thêm bài đã chấm để nhận xét xu hướng rõ hơn.',
        color: 'text-blue-700',
        bg: 'bg-blue-50',
        icon: FiMinus,
      };
    }

    if (delta > 0) {
      return {
        avg,
        latest,
        trend: 'up',
        text: 'Đang tiến bộ',
        note: `Bài gần nhất tăng ${delta.toFixed(1)} điểm trên thang 10 so với bài trước.`,
        color: 'text-green-700',
        bg: 'bg-green-50',
        icon: FiTrendingUp,
      };
    }

    return {
      avg,
      latest,
      trend: 'down',
      text: 'Có dấu hiệu giảm',
      note: `Bài gần nhất giảm ${Math.abs(delta).toFixed(1)} điểm trên thang 10 so với bài trước.`,
      color: 'text-amber-700',
      bg: 'bg-amber-50',
      icon: FiTrendingDown,
    };
  }, [scoreChartData]);

  const loadHomeworks = async () => {
    setLoading(true);
    try {
      // Get student's homeworks from their enrolled classes
      const { data: allHomeworks } = await api.get('/homeworks/student/list');
      setHomeworks(allHomeworks || []);

      // Load submissions for each homework
      const subs = {};
      const list = allHomeworks || [];
      for (let start = 0; start < list.length; start += 6) {
        await Promise.all(list.slice(start, start + 6).map(async hw => {
          try {
            const { data } = await api.get('/homeworks/' + hw._id + '/my-submission');
            subs[hw._id] = data;
          } catch {
            // Never replace a submission whose previous images could not be loaded.
            subs[hw._id] = { loadFailed: true };
          }
        }));
      }
      setLoadError(false);
      setSubmissions(subs);
    } catch (err) {
      setLoadError(true);
      toast.error(err.response?.data?.message || 'Lỗi tải bài tập');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHomeworks();
  }, []);

  const handleImageUpload = async (files, homeworkId) => {
    if (!files || files.length === 0) return;

    setUploadingImages(prev => ({ ...prev, [homeworkId]: true }));
    try {
      const uploadedImages = [];

      for (const file of files) {
        const compressedFile = await compressImageFile(file);
        const formData = new FormData();
        formData.append('file', compressedFile);
        const { data } = await api.post('/upload/image', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        uploadedImages.push({ url: data.url, uploadedAt: new Date() });
      }

      // Get current submission or create new one
      const currentSub = submissions[homeworkId];
      const existingImages = currentSub?.submissionImages || [];
      const allImages = [...existingImages, ...uploadedImages];

      // Submit homework
      const { data } = await api.post(`/homeworks/${homeworkId}/submit`, {
        submissionImages: allImages
      });

      setSubmissions(prev => ({
        ...prev,
        [homeworkId]: data
      }));
      refreshAccess();

      setDrafts(prev => ({ ...prev, [homeworkId]: [] }));
      toast.success('Đã nộp bài thành công!');
    } catch (err) {
      console.error('Upload error:', err);
      toast.error(err.response?.data?.message || 'Lỗi tải ảnh');
    } finally {
      setUploadingImages(prev => ({ ...prev, [homeworkId]: false }));
    }
  };

  const handleRemoveImage = async (homeworkId, imageIndex) => {
    setUploadingImages(prev => ({ ...prev, [homeworkId]: true }));
    try {
      const currentSub = submissions[homeworkId];
      const newImages = currentSub.submissionImages.filter((_, idx) => idx !== imageIndex);

      const { data } = await api.post(`/homeworks/${homeworkId}/submit`, {
        submissionImages: newImages
      });

      setSubmissions(prev => ({
        ...prev,
        [homeworkId]: data
      }));
      refreshAccess();

      toast.success('Xóa ảnh thành công');
    } catch (err) {
      console.error('Remove image error:', err);
      toast.error(err.response?.data?.message || 'Lỗi xóa ảnh');
    } finally {
      setUploadingImages(prev => ({ ...prev, [homeworkId]: false }));
    }
  };

  const handleReplaceImage = async (file, homeworkId, imageIndex) => {
    if (!file) return;

    setUploadingImages(prev => ({ ...prev, [homeworkId]: true }));
    try {
      const compressedFile = await compressImageFile(file);
      const formData = new FormData();
      formData.append('file', compressedFile);
      const { data: uploaded } = await api.post('/upload/image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      const currentSub = submissions[homeworkId];
      const nextImages = [...(currentSub?.submissionImages || [])];
      nextImages[imageIndex] = { url: uploaded.url, uploadedAt: new Date() };

      const { data } = await api.post(`/homeworks/${homeworkId}/submit`, {
        submissionImages: nextImages
      });

      setSubmissions(prev => ({
        ...prev,
        [homeworkId]: data
      }));
      refreshAccess();

      toast.success('Đổi ảnh thành công');
    } catch (err) {
      console.error('Replace image error:', err);
      toast.error(err.response?.data?.message || 'Lỗi đổi ảnh');
    } finally {
      setUploadingImages(prev => ({ ...prev, [homeworkId]: false }));
    }
  };

  const getStatus = (submission) => {
    if (submission?.loadFailed) return { text: 'Chưa tải được', color: 'text-red-600', bg: 'bg-red-50' };
    if (!submission) return { text: 'Chưa nộp', color: 'text-gray-500', bg: 'bg-gray-100' };
    if (submission.status === 'graded') {
      return { text: `Đã chấm: ${submission.score}/${submission.maxScore}`, color: 'text-green-600', bg: 'bg-green-100' };
    }
    return { text: 'Chờ chấm', color: 'text-yellow-600', bg: 'bg-yellow-100' };
  };

  if (loading) {
    return (
      <div className="study-page study-StudentHomeworkPage" data-theme={theme}>
        <Navbar />
        <div className="flex items-center justify-center min-h-[calc(100vh-4rem)]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Đang tải bài tập...</p>
        </div>
        </div>
      </div>
    );
  }

  const TrendIcon = scoreSummary.icon;

  return (
    <div className="study-page study-StudentHomeworkPage" data-theme={theme}>
      <Navbar />
      <div className="study-content">
        <StudyPageHeading icon={FiBook} eyebrow="HỌC MỘT CHÚT. GIỎI HƠN MỘT CHÚT." title="Bài tập của bạn" description="Từng bài làm nhỏ, từng bước tiến lớn. Nộp bài và nhìn lại hành trình học tập của mình." stats={[
          { label: 'Bài được giao', value: homeworks.length },
          { label: 'Đã nộp bài', value: homeworks.filter(hw => submissions[hw._id]?.submissionImages?.length || submissions[hw._id]?.status === 'graded').length },
          { label: 'Đã chấm điểm', value: scoreChartData.length },
        ]} />

        <details className="hub-scores"><summary>Xem biểu đồ điểm bài tập</summary>
        <div className="study-panel mb-6">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <FiBarChart2 className="text-blue-600" /> Biểu đồ điểm bài tập
              </h2>
              <p className="text-sm text-gray-500 mt-1">Theo dõi điểm đã chấm để xem con đang tiến bộ, ổn định hay cần chú ý thêm.</p>
            </div>
            <div className={`study-summary px-4 py-3 ${scoreSummary.bg} min-w-[190px]`}>
              <div className={`flex items-center gap-2 text-sm font-semibold ${scoreSummary.color}`}>
                <TrendIcon size={16} /> {scoreSummary.text}
              </div>
              <p className="text-xs text-gray-600 mt-1">{scoreSummary.note}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
            <div className="study-score-stat rounded-lg border border-gray-200 p-3">
              <p className="text-xs text-gray-500">Bài đã chấm</p>
              <p className="text-xl font-bold text-gray-900">{scoreChartData.length}</p>
            </div>
            <div className="study-score-stat rounded-lg border border-gray-200 p-3">
              <p className="text-xs text-gray-500">Điểm trung bình</p>
              <p className="text-xl font-bold text-blue-600">{scoreChartData.length ? scoreSummary.avg.toFixed(1) : '--'}/10</p>
            </div>
            <div className="study-score-stat rounded-lg border border-gray-200 p-3 col-span-2 md:col-span-1">
              <p className="text-xs text-gray-500">Bài gần nhất</p>
              <p className="text-xl font-bold text-green-600">{scoreSummary.latest ? `${scoreSummary.latest.score10}/10` : '--'}</p>
            </div>
          </div>

          <HomeworkScoreChart data={scoreChartData} />
        </div>

        </details>
        {loadError ? <button className="hub-action" onClick={loadHomeworks}>Tải lại bài tập</button> : homeworks.length === 0 ? (
          <StudyEmptyState icon={FiBook} title="Một khoảng nghỉ nhỏ." description="Bạn chưa có bài tập được giao. Khi thầy cô giao bài mới, chúng sẽ xuất hiện ở đây." />
        ) : (
          <div id="homework-list" className="space-y-4" style={{ scrollMarginTop: '148px' }}>
            <p className="text-sm text-gray-500" role="status">
              Hiển thị {pageStart + 1}–{Math.min(pageStart + HOMEWORKS_PER_PAGE, homeworks.length)} / {homeworks.length} bài tập
            </p>
            {visibleHomeworks.map((hw) => {
              const sub = submissions[hw._id];
              const status = getStatus(sub);
              const isExpanded = expandedHw === hw._id;
              const hasSubmitted = Boolean(sub?.submittedAt || sub?.submissionImages?.length);
              const answerKey = sub?.answerKey || '';
              const solutionImages = sub?.solutionImages || [];
              const solutionPdfAttachments = sub?.solutionPdfAttachments || [];
              const hasAnswers = Boolean(answerKey.trim() || solutionImages.length > 0 || solutionPdfAttachments.length > 0);

              return (
                <div
                  key={hw._id} id={"task-" + hw._id}
                  className="study-card overflow-hidden"
                >
                  {/* Header */}
                  <button
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedHw(isExpanded ? null : hw._id)}
                    className="study-card-header w-full flex items-center justify-between transition"
                  >
                    <div className="text-left flex-1">
                      <h2 className="text-lg font-semibold text-gray-900">{hw.title}</h2>
                      <p className="text-sm text-gray-600 mt-1">
                        Lớp: {hw.class?.name} | Điểm tối đa: {hw.maxScore}
                      </p>
                      {hw.dueDate && (
                        <p className="text-sm text-gray-500 mt-1">
                          Hạn chót: {new Date(hw.dueDate).toLocaleString('vi-VN', {dateStyle:'short', timeStyle:'short'})}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-4">
                      <span className={`px-3 py-1 rounded-full text-sm font-medium ${status.bg} ${status.color} flex items-center gap-1`}>
                        {sub?.status === 'graded' ? <FiCheck /> : <FiClock />}
                        {status.text}
                      </span>
                    </div>
                  </button>

                  {/* Expanded Content */}
                  {isExpanded && (
                    <div className="hub-work">
                      <section>
                      <h3>Đề bài</h3>
                      {/* Description */}
                      {hw.description && (
                        <div className="mb-6">

                          <div
                            className="lesson-content text-gray-700 leading-7 overflow-x-auto"
                            dangerouslySetInnerHTML={{ __html: renderLatexContent(hw.description) }}
                          />
                        </div>
                      )}

                      {/* Question Image */}
                      {hw.questionImage?.url && (
                        <div className="mb-6">
                          <h3 className="font-medium text-gray-900 mb-2">Ảnh đề bài:</h3>
                          <button
                            onClick={() => setPreviewImage(getUploadUrl(hw.questionImage.url))}
                            className="relative inline-block group"
                          >
                            <img
                              src={getUploadUrl(hw.questionImage.url)}
                              alt="Question"
                              className="max-w-md h-auto rounded border border-gray-300 cursor-pointer hover:opacity-75 transition"
                            />
                            <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                              <FiEye className="text-white" size={24} />
                            </div>
                          </button>
                        </div>
                      )}

                      {hw.pdfAttachments?.length > 0 && (
                        <div className="mb-6">
                          <h3 className="font-medium text-gray-900 mb-2">File PDF đề bài:</h3>
                          <div className="space-y-2">
                            {hw.pdfAttachments.map((file, index) => (
                              <a
                                key={`${file.url}-${index}`}
                                href={getUploadUrl(file.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm text-blue-700 hover:bg-blue-100"
                              >
                                <span className="truncate">{file.filename || `De bai ${index + 1}.pdf`}</span>
                                <FiDownload className="shrink-0" size={15} />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {!hw.description && !hw.questionImage?.url && !hw.pdfAttachments?.length && <p>{hw.title}</p>}
                      </section>
                      <section>
                      <h3>Bài làm của bạn</h3>
                      {/* Current Submission Images */}
                      {sub?.submissionImages && sub.submissionImages.length > 0 && (
                        <div className="mb-6">
                          <h3 className="font-medium text-gray-900 mb-2">
                            Bài làm của bạn ({sub.submissionImages.length} ảnh):
                          </h3>
                          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                            {sub.submissionImages.map((img, idx) => (
                              <div key={idx} className="relative group">
                                <button
                                  onClick={() => setPreviewImage(getUploadUrl(img.url))}
                                  className="w-full relative"
                                >
                                   
                                  <img
                                    src={getUploadUrl(img.url)}
                                    alt={`Submission ${idx + 1}`}
                                    className="w-full h-32 object-cover rounded border border-gray-300 cursor-pointer hover:opacity-75 transition"
                                  />
                                  <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                                    <FiEye className="text-white" size={20} />
                                  </div>
                                </button>
                                {sub.status !== 'graded' && !uploadingImages[hw._id] && (
                                  <div className="absolute top-1 right-1 flex gap-1">
                                    <label
                                      className="bg-white text-blue-600 rounded-full p-1 shadow cursor-pointer hover:bg-blue-50"
                                      title="Đổi ảnh"
                                    >
                                      <FiEdit2 size={14} />
                                      <input
                                        type="file"
                                        accept="image/*"
                                        onChange={(e) => {
                                          handleReplaceImage(e.target.files?.[0], hw._id, idx);
                                          e.target.value = '';
                                        }}
                                        className="hidden"
                                      />
                                    </label>
                                    <button
                                      onClick={() => handleRemoveImage(hw._id, idx)}
                                      className="bg-red-500 text-white rounded-full p-1 hover:bg-red-600"
                                      title="Xóa ảnh"
                                    >
                                      <FiX size={14} />
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {sub?.loadFailed ? <button className="hub-action" onClick={loadHomeworks}>Thử tải lại bài làm</button> :
                        sub?.status !== 'graded' && <SubmissionDraft files={drafts[hw._id] || []}
                        busy={uploadingImages[hw._id]}
                        onChange={files => setDrafts(prev => ({ ...prev, [hw._id]: files }))}
                        onSubmit={() => handleImageUpload(drafts[hw._id], hw._id)} />}
                      </section>
                      {/* Feedback Section */}
                      {sub?.status === 'graded' && (
                        <div className="bg-white rounded-lg p-4 border border-green-200">
                          <h3 className="font-medium text-gray-900 mb-3">Kết quả chấm điểm:</h3>
                          <div className="grid grid-cols-2 gap-4 mb-4">
                            <div>
                              <p className="text-sm text-gray-600">Điểm</p>
                              <p className="text-2xl font-bold text-green-600">
                                {sub.score}/{hw.maxScore}
                              </p>
                            </div>
                            <div>
                              <p className="text-sm text-gray-600">Chấm ngày</p>
                              <p className="text-sm text-gray-900">
                                {new Date(sub.gradedAt).toLocaleDateString('vi-VN')}
                              </p>
                            </div>
                          </div>

                          {sub.feedback && (
                            <div>
                              <p className="text-sm font-medium text-gray-700 mb-2">Nhận xét:</p>
                              <p className="text-sm text-gray-700 bg-gray-50 p-3 rounded whitespace-pre-wrap">
                                {sub.feedback}
                              </p>
                            </div>
                          )}
                          {(hw.answerKey?.trim() || hw.solutionImages?.length > 0 || hw.solutionPdfAttachments?.length > 0) && (
                            <div className="mt-4 border-t border-green-100 pt-4">
                              <h3 className="font-medium text-gray-900 mb-3 flex items-center gap-2">
                                <FiHelpCircle className="text-blue-600" /> Gợi ý đáp án
                              </h3>

                              {hw.answerKey?.trim() && (
                                <div className="mb-4">
                                  <p className="text-sm font-medium text-gray-700 mb-2">Đáp án tham khảo:</p>
                                  <div
                                    className="lesson-content text-sm text-gray-700 bg-blue-50 border border-blue-100 p-2 rounded leading-6 overflow-x-auto"
                                    dangerouslySetInnerHTML={{ __html: renderLatexContent(hw.answerKey) }}
                                  />
                                </div>
                              )}

                              {hw.solutionImages?.length > 0 && (
                                <div>
                                  <p className="text-sm font-medium text-gray-700 mb-2">Ảnh lời giải mẫu:</p>
                                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                                    {hw.solutionImages.map((img, idx) => (
                                      <button
                                        key={`${img.url}-${idx}`}
                                        type="button"
                                        onClick={() => setPreviewImage(getUploadUrl(img.url))}
                                        className="relative group"
                                      >
                                        <img
                                          src={getUploadUrl(img.url)}
                                          alt={`Gợi ý đáp án ${idx + 1}`}
                                          className="w-full h-32 object-cover rounded border border-blue-100 cursor-pointer hover:opacity-75 transition"
                                        />
                                        <span className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                                          <FiEye className="text-white" size={20} />
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {hw.solutionPdfAttachments?.length > 0 && (
                                <div className="mt-4">
                                  <p className="text-sm font-medium text-gray-700 mb-2">File PDF lời giải mẫu:</p>
                                  <div className="space-y-2">
                                    {hw.solutionPdfAttachments.map((file, index) => (
                                      <a
                                        key={`${file.url}-${index}`}
                                        href={getUploadUrl(file.url)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm text-blue-700 hover:bg-blue-100"
                                      >
                                        <span className="truncate">{file.filename || `Loi giai ${index + 1}.pdf`}</span>
                                        <FiDownload className="shrink-0" size={15} />
                                      </a>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {hasSubmitted && hasAnswers && (
                        <div className="mt-4 bg-white rounded-lg p-4 border border-blue-200">
                          <h3 className="font-medium text-gray-900 mb-3 flex items-center gap-2">
                            <FiHelpCircle className="text-blue-600" /> Đáp án sau khi nộp bài
                          </h3>

                          {answerKey.trim() && (
                            <div className="mb-4">
                              <p className="text-sm font-medium text-gray-700 mb-2">Đáp án tham khảo:</p>
                              <div
                                className="lesson-content text-sm text-gray-700 bg-blue-50 border border-blue-100 p-3 rounded leading-6 overflow-x-auto"
                                dangerouslySetInnerHTML={{ __html: renderLatexContent(answerKey) }}
                              />
                            </div>
                          )}

                          {solutionImages.length > 0 && (
                            <div>
                              <p className="text-sm font-medium text-gray-700 mb-2">Ảnh lời giải mẫu:</p>
                              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                                {solutionImages.map((img, idx) => (
                                  <button
                                    key={`${img.url}-${idx}`}
                                    type="button"
                                    onClick={() => setPreviewImage(getUploadUrl(img.url))}
                                    className="relative group"
                                  >
                                    <img
                                      src={getUploadUrl(img.url)}
                                      alt={`Đáp án ${idx + 1}`}
                                      className="w-full h-32 object-cover rounded border border-blue-100 cursor-pointer hover:opacity-75 transition"
                                    />
                                    <span className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                                      <FiEye className="text-white" size={20} />
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {solutionPdfAttachments.length > 0 && (
                            <div className="mt-4">
                              <p className="text-sm font-medium text-gray-700 mb-2">File PDF lời giải mẫu:</p>
                              <div className="space-y-2">
                                {solutionPdfAttachments.map((file, index) => (
                                  <a
                                    key={`${file.url}-${index}`}
                                    href={getUploadUrl(file.url)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm text-blue-700 hover:bg-blue-100"
                                  >
                                    <span className="truncate">{file.filename || `Loi giai ${index + 1}.pdf`}</span>
                                    <FiDownload className="shrink-0" size={15} />
                                  </a>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {totalPages > 1 && (
              <nav aria-label="Phân trang bài tập" className="flex flex-wrap items-center justify-center gap-3 pt-4 text-sm">
                <button type="button" onClick={() => changePage(currentPage - 1)} disabled={currentPage === 1}
                  className="rounded-lg border border-[var(--theme-border)] px-4 py-2 disabled:opacity-40 disabled:cursor-not-allowed">
                  Trước
                </button>
                <label className="flex items-center gap-2">
                  Trang
                  <select aria-label="Chọn trang bài tập" value={currentPage} onChange={event => changePage(Number(event.target.value))}
                    className="rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] px-3 py-2 text-[var(--theme-text)]">
                    {Array.from({ length: totalPages }, (_, index) => (
                      <option key={index + 1} value={index + 1}>{index + 1}</option>
                    ))}
                  </select>
                  / {totalPages}
                </label>
                <button type="button" onClick={() => changePage(currentPage + 1)} disabled={currentPage === totalPages}
                  className="rounded-lg border border-[var(--theme-border)] px-4 py-2 disabled:opacity-40 disabled:cursor-not-allowed">
                  Sau
                </button>
              </nav>
            )}
          </div>
        )}
      </div>

      {/* Image Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div className="max-w-2xl max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setPreviewImage(null)}
              className="absolute top-4 right-4 bg-white rounded-full p-2 hover:bg-gray-100"
            >
              <FiX size={24} />
            </button>
            <img
              src={previewImage}
              alt="Preview"
              className="w-full h-full object-contain rounded"
            />
          </div>
        </div>
      )}
    </div>
  );
}


function DraftImage({ file, remove, busy }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);
  return <div className="hub-preview">
    {url && <img src={url} alt="Ảnh chờ nộp"/>}
    <span>{file.name}</span>
    <button disabled={busy} onClick={remove} aria-label={'Bỏ ảnh ' + file.name}><FiX/></button>
  </div>;
}

function SubmissionDraft({ files, onChange, busy, onSubmit }) {
  function add(list) {
    if (busy) return;
    const valid = Array.from(list).filter(file => file.type.startsWith('image/'));
    if (valid.length !== list.length) toast.error('Vui lòng chọn tệp hình ảnh.');
    onChange([...files, ...valid]);
  }
  return <div className="hub-draft">
    <label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); add(e.dataTransfer.files); }}>
      <input type="file" multiple accept="image/*" disabled={busy} className="sr-only"
        onChange={e => { add(e.target.files); e.target.value = ''; }}/>
      <FiUpload size={32}/> Thêm ảnh bài làm
      <small>Chọn ảnh hoặc kéo thả vào đây</small>
    </label>
    {files.map((file,i) => <DraftImage key={i} file={file} busy={busy}
      remove={() => onChange(files.filter((_,j) => j !== i))}/>)}
    <button className="hub-action" disabled={!files.length || busy} onClick={onSubmit}>
      {busy ? 'Đang nộp…' : 'Nộp bài →'}
    </button>
    {!!files.length && <small role="status">{busy ? 'Đang tải ảnh lên…' : 'Ảnh mới chưa nộp. Hãy nộp trước khi rời trang.'}</small>}
  </div>;
}
