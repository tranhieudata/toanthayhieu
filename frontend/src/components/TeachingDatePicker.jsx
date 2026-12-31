import { useEffect, useRef, useState } from 'react';
import { FiCalendar, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { classTeachingCalendar, DAYS, teachingDayStatuses, todayKey } from '../utils/weeklyTeachingPlan';

const fullDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone: 'UTC' });

const colors = {
  completed: { label: 'Đã dạy', cell: 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200', dot: 'bg-emerald-600' },
  planned: { label: 'Chưa dạy', cell: 'bg-blue-50 text-blue-800 hover:bg-blue-100', dot: 'bg-blue-400' },
  partial: { label: 'Dạy một phần', cell: 'bg-amber-100 text-amber-900 hover:bg-amber-200', dot: 'bg-amber-500' },
  off: { label: 'Nghỉ / dời', cell: 'bg-red-100 text-red-800 hover:bg-red-200', dot: 'bg-red-600' },
};

function TeachingCalendar({ classroom, date, sessions, holidays, onSelect, onClose, children }) {
  const today = todayKey();
  const startMonth = classroom.startDate?.slice(0, 7);
  const endMonth = classroom.endDate?.slice(0, 7);
  const [month, setMonth] = useState(() => {
    const current = (date || today).slice(0, 7);
    if (startMonth && current < startMonth) return startMonth;
    if (endMonth && current > endMonth) return endMonth;
    return current;
  });
  const { weekdays, weeks } = classTeachingCalendar(classroom, month);
  const statuses = teachingDayStatuses(classroom, sessions, holidays);

  function changeMonth(offset) {
    const first = new Date(`${month}-01T00:00:00Z`);
    first.setUTCMonth(first.getUTCMonth() + offset);
    setMonth(first.toISOString().slice(0, 7));
  }

  return (
    <div id="teaching-calendar" role="group" aria-label="Lịch dạy của lớp"
      className="absolute left-0 top-full z-30 mt-1 max-h-[70vh] w-full min-w-[15rem] max-w-sm overflow-y-auto overscroll-contain rounded-lg border border-gray-200 bg-white p-3 shadow-lg">
      {weekdays.length ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <button type="button" aria-label="Tháng trước" disabled={Boolean(startMonth && month <= startMonth)}
              onClick={() => changeMonth(-1)} className="rounded-md p-2 hover:bg-gray-100 disabled:opacity-40"><FiChevronLeft /></button>
            <p aria-live="polite" className="text-sm font-semibold text-gray-900">Tháng {Number(month.slice(5, 7))}/{month.slice(0, 4)}</p>
            <button type="button" aria-label="Tháng sau" disabled={Boolean(endMonth && month >= endMonth)}
              onClick={() => changeMonth(1)} className="rounded-md p-2 hover:bg-gray-100 disabled:opacity-40"><FiChevronRight /></button>
          </div>
          {weeks.length ? (
            <div className="mt-2 grid gap-1 text-center" style={{ gridTemplateColumns: `repeat(${weekdays.length}, minmax(0, 1fr))` }}>
              {weekdays.map(day => <span key={day} className="py-1 text-xs font-medium text-gray-500">{DAYS[day]}</span>)}
              {weeks.flatMap((week, index) => week.map((day, column) => {
                if (!day) return <span key={`${index}-${column}`} aria-hidden="true" />;
                const states = statuses.get(day) || ['planned'];
                const label = states.map(state => colors[state].label).join(', ');
                return (
                <button key={day} type="button" aria-label={`${fullDate.format(new Date(day))}, ${label}`} title={label}
                  aria-pressed={day === date} aria-current={day === today ? 'date' : undefined}
                  onClick={() => onSelect(day)}
                  className={`relative min-h-11 rounded-md sm:min-h-9 px-1 py-2 text-sm font-semibold ${colors[states[0]].cell} ${day === date ? 'ring-2 ring-inset ring-slate-800' : ''}`}>
                  {Number(day.slice(8, 10))}
                  {states.length > 1 && <span className="absolute inset-x-0 bottom-1 flex justify-center gap-0.5">
                    {states.map(state => <span key={state} className={`h-1.5 w-1.5 rounded-full ${colors[state].dot}`} />)}
                  </span>}
                </button>
                );
              }))}
            </div>
          ) : <p className="py-3 text-sm text-gray-500">Tháng này lớp không có ngày dạy theo lịch.</p>}
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 border-t pt-2 text-xs text-gray-700">
            {Object.values(colors).map(({ label, dot }) => (
              <span key={label} className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${dot}`} />{label}
              </span>
            ))}
          </div>
        </>
      ) : <p className="p-1 text-sm text-gray-500">Lớp này chưa có lịch học.</p>}
      {date?.startsWith(month) && children && (
        <div className="mt-3 space-y-2 border-t pt-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <strong>{date.split('-').reverse().join('/')}</strong>
            <button type="button" onClick={onClose} className="rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white">Xong</button>
          </div>
          {children}
        </div>
      )}
    </div>
  );
}

export default function TeachingDatePicker({ classroom, date, sessions = [], holidays = [], open, onOpenChange, onSelect, children }) {
  const container = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function closeOutside(event) {
      if (!container.current?.contains(event.target)) onOpenChange(false);
    }
    function closeOnEscape(event) {
      if (event.key !== 'Escape' || event.target.closest('dialog')) return;
      onOpenChange(false);
      trigger.current?.focus();
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={container} className="relative">
      <span id="teaching-date-label" className="mb-1 block text-xs font-medium text-gray-500">Ngày dạy</span>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls={open ? 'teaching-calendar' : undefined}
        aria-labelledby="teaching-date-label teaching-date-value" disabled={!classroom}
        onClick={() => onOpenChange(!open)} className="input-field flex items-center justify-between gap-2 text-left disabled:opacity-50">
        <span id="teaching-date-value">{date ? date.split('-').reverse().join('/') : 'Chọn ngày dạy'}</span>
        <FiCalendar aria-hidden="true" className="shrink-0 text-blue-600" />
      </button>
      {open && classroom && (
        <TeachingCalendar key={classroom._id} classroom={classroom} date={date} sessions={sessions} holidays={holidays}
          onSelect={onSelect} onClose={() => { onOpenChange(false); trigger.current?.focus(); }}>
          {children}
        </TeachingCalendar>
      )}
    </div>
  );
}
