import { useEffect, useState } from 'react';
import { FiEdit2, FiExternalLink, FiFileText, FiMenu, FiPlus, FiToggleLeft, FiToggleRight, FiTrash2, FiX } from 'react-icons/fi';
import { LESSON_SECTIONS, lessonSectionKey, lessonSections } from '../utils/lessonSections';
import { openExamPrintLink } from '../utils/examPrint';
import { normalizeSearch } from '../utils/weeklyTeachingPlan';
import '../styles/content-manager.css';

const iconButton = 'rounded-lg p-2 text-gray-500 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500';

// Most exercises repeat the lesson's name, which is already shown right above.
function HomeworkLinks({ lesson, items }) {
  if (!items.length) return null;
  const style = 'inline-flex max-w-full items-start gap-1 rounded text-left text-xs text-gray-500 hover:text-blue-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500';
  return <div className="flex flex-wrap gap-x-3 gap-y-1 pb-1">
    {items.map(item => {
      const label = normalizeSearch(item.title).includes(normalizeSearch(lesson.title)) ? 'Bài tập về nhà' : item.title;
      const content = <><FiFileText size={12} aria-hidden="true" className="mt-0.5 shrink-0" /><span className="min-w-0 break-words">{label}</span></>;
      return item.isExam
        ? <button key={item._id} type="button" title={`Mở trang in: ${item.title}`} onClick={() => openExamPrintLink(item._id)} className={style}>{content}</button>
        : <a key={item._id} title={item.title} href={item.path || `/admin/homeworks?homeworkId=${item._id}`} target="_blank" rel="noreferrer" draggable={false} className={style}>{content}</a>;
    })}
  </div>;
}

export default function LessonBoard({ lessons, homework, moving, onMovingEnd, loading, error, search, onRetry, onOpen, onEdit, onView, onDelete, onToggle, onCreate, onMove, onReorder }) {
  const [checkedIds, setCheckedIds] = useState([]);
  const [dragId, setDragId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [mobileSection, setMobileSection] = useState('algebra');
  const query = normalizeSearch(search);
  const sections = lessonSections(lessons.filter(lesson => normalizeSearch(lesson.title).includes(query)));
  const canReorder = !query && !moving;
  const dragged = lessons.find(lesson => lesson._id === dragId);
  const checked = lessons.filter(lesson => checkedIds.includes(lesson._id));

  useEffect(() => { if (!moving) setCheckedIds([]); }, [moving]);

  const toggleChecked = ids => setCheckedIds(current => ids.every(id => current.includes(id))
    ? current.filter(id => !ids.includes(id)) : [...new Set([...current, ...ids])]);
  const openOrCheck = lesson => moving ? toggleChecked([lesson._id]) : onOpen(lesson);
  const endDrag = () => { setDragId(null); setDropTarget(null); };
  const moveChecked = section => {
    onMove(checked.filter(lesson => lessonSectionKey(lesson) !== section).map(lesson => lesson._id), section);
    onMovingEnd();
  };

  if (loading) return (
    <div role="status" aria-label="Đang tải bài học" className="grid gap-4 xl:grid-cols-2">
      {LESSON_SECTIONS.map(section => <div key={section.key} className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
        {[0, 1, 2, 3, 4].map(row => <div key={row} className="content-skeleton h-10" />)}
      </div>)}
    </div>
  );
  if (error) return <p role="alert" className="card p-8 text-center text-sm text-red-700">Không tải được danh sách bài học. <button type="button" onClick={onRetry} className="font-medium underline">Thử lại</button></p>;

  return (
    <>
      <div role="group" aria-label="Chọn phần" className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-gray-200 p-1 xl:hidden">
        {sections.map(section => <button key={section.key} type="button" aria-pressed={mobileSection === section.key} onClick={() => setMobileSection(section.key)}
          className={`rounded-md px-3 py-2 text-sm font-semibold ${mobileSection === section.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>
          {section.label} <span className="font-normal tabular-nums">{section.lessons.length}</span>
        </button>)}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        {sections.map(section => {
          const ids = section.lessons.map(lesson => lesson._id);
          const allChecked = ids.length > 0 && ids.every(id => checkedIds.includes(id));
          const acceptsDrag = dragged && lessonSectionKey(dragged) !== section.key;
          return (
            <section key={section.key} aria-labelledby={`section-${section.key}`}
              className={`lesson-section min-w-0 rounded-xl border border-gray-200 bg-white ${mobileSection === section.key ? '' : 'hidden xl:block'} ${acceptsDrag && dropTarget === section.key ? 'is-drop-target' : ''}`}
              onDragOver={event => { if (acceptsDrag) { event.preventDefault(); if (dropTarget !== section.key) setDropTarget(section.key); } }}
              onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget(null); }}
              onDrop={event => { if (acceptsDrag) { event.preventDefault(); onMove([dragId], section.key); endDrag(); } }}>
              <header className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
                {moving && <input type="checkbox" className="h-4 w-4 shrink-0" aria-label={`Chọn tất cả bài ${section.label}`} disabled={!ids.length} checked={allChecked} onChange={() => toggleChecked(ids)} />}
                <h2 id={`section-${section.key}`} className="flex-1 font-bold text-gray-900">{section.label} <span className="ml-1 text-sm font-normal tabular-nums text-gray-500">{ids.length} bài</span></h2>
                <button type="button" onClick={() => onCreate(section.key)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-blue-700 hover:bg-blue-50"><FiPlus size={15} /> Thêm bài</button>
              </header>
              {!ids.length && <p className="px-6 py-10 text-center text-sm text-gray-500">
                {query ? 'Không có bài phù hợp.' : 'Chưa có bài. Kéo bài từ phần kia sang, hoặc bấm “Chuyển Đại số / Hình học”.'}
              </p>}
              <ol className="divide-y divide-gray-100">
                {section.lessons.map((lesson, index) => (
                  // Rows are dragged from the title and the handle, so neither is a <button>: browsers may not start a drag inside one.
                  <li key={lesson._id} draggable={canReorder}
                    className={`lesson-row group flex items-center gap-2 px-4 py-2 ${checkedIds.includes(lesson._id) ? 'bg-blue-50' : 'hover:bg-gray-50'} ${dragId === lesson._id ? 'opacity-40' : ''} ${dropTarget === lesson._id ? 'is-drop-target' : ''}`}
                    onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', lesson._id); setDragId(lesson._id); }}
                    onDragOver={event => { if (dragged && !acceptsDrag) { event.preventDefault(); if (dropTarget !== lesson._id) setDropTarget(lesson._id); } }}
                    onDrop={event => { if (dragged && !acceptsDrag) { event.preventDefault(); onReorder(dragId, lesson._id); endDrag(); } }}
                    onDragEnd={endDrag}>
                    {moving ? <input type="checkbox" className="h-4 w-4 shrink-0" aria-label={`Chọn bài ${lesson.title}`} checked={checkedIds.includes(lesson._id)} onChange={() => toggleChecked([lesson._id])} />
                    : <span role="button" tabIndex={canReorder ? 0 : -1} aria-disabled={!canReorder} title={canReorder ? 'Kéo để sắp xếp hoặc chuyển phần' : 'Xóa tìm kiếm để sắp xếp'}
                      aria-label={`Di chuyển ${lesson.title}. Dùng phím mũi tên lên hoặc xuống.`}
                      onKeyDown={event => {
                        if (!canReorder) return;
                        const target = event.key === 'ArrowUp' ? ids[index - 1] : event.key === 'ArrowDown' ? ids[index + 1] : null;
                        if (!target) return;
                        event.preventDefault();
                        onReorder(lesson._id, target);
                      }}
                      className={`hidden shrink-0 rounded p-1 text-gray-400 sm:block ${canReorder ? 'cursor-grab' : 'opacity-40'}`}><FiMenu size={16} aria-hidden="true" /></span>}
                    <span aria-hidden="true" className="w-5 shrink-0 text-right text-xs tabular-nums text-gray-500">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                    <div role="button" tabIndex={0} onClick={() => openOrCheck(lesson)}
                      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openOrCheck(lesson); } }}
                      className="cursor-pointer select-none rounded py-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500">
                      <span className="break-words text-sm font-medium text-gray-900 group-hover:text-blue-700">{lesson.title}</span>
                      {!lesson.isPublished && <span className="ml-2 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">Nháp</span>}
                      {lesson.duration && <span className="ml-2 text-xs text-gray-500">{lesson.duration} phút</span>}
                    </div>
                    <HomeworkLinks lesson={lesson} items={homework.filter(item => item.lesson === lesson._id)} />
                    </div>
                    <div className="flex shrink-0 items-center">
                      <button type="button" role="switch" aria-checked={lesson.isPublished} aria-label={`Hiển thị ${lesson.title}`} onClick={event => onToggle(event, lesson._id)}
                        title={lesson.isPublished ? 'Đang bật – Nhấn để tắt' : 'Đang tắt – Nhấn để bật'} className={`${iconButton} ${lesson.isPublished ? 'text-green-600' : ''}`}>
                        {lesson.isPublished ? <FiToggleRight size={20} /> : <FiToggleLeft size={20} />}
                      </button>
                      <button type="button" onClick={() => onView(lesson._id)} title="Xem như học sinh" aria-label={`Xem ${lesson.title} như học sinh`} className={`${iconButton} hidden sm:block`}><FiExternalLink size={16} /></button>
                      <button type="button" onClick={() => onEdit(lesson)} title="Sửa" aria-label={`Sửa ${lesson.title}`} className={iconButton}><FiEdit2 size={16} /></button>
                      <button type="button" onClick={() => onDelete(lesson._id)} title="Xóa" aria-label={`Xóa ${lesson.title}`} className={`${iconButton} hover:text-red-700`}><FiTrash2 size={16} /></button>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>

      {moving && <div className="pointer-events-none sticky bottom-0 z-20 flex justify-center pt-4">
        <div role="region" aria-label="Bài đang chọn" className="selection-bar pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm shadow-xl">
          <span className="px-1 font-medium tabular-nums text-gray-900">{checked.length ? `Đã chọn ${checked.length} bài` : 'Tick các bài cần chuyển'}</span>
          {LESSON_SECTIONS.filter(section => checked.some(lesson => lessonSectionKey(lesson) !== section.key)).map(section => (
            <button key={section.key} type="button" onClick={() => moveChecked(section.key)} className="btn-primary px-3 py-1.5">Chuyển sang {section.label}</button>
          ))}
          <button type="button" onClick={onMovingEnd} aria-label="Thôi chuyển" title="Thôi chuyển (Esc)" className={iconButton}><FiX size={16} /></button>
        </div>
      </div>}
    </>
  );
}
