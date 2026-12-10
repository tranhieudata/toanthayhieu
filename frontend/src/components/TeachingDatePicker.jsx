import { useEffect, useRef, useState } from 'react';
import { FiCalendar, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { classTeachingCalendar, DAYS, todayKey } from '../utils/weeklyTeachingPlan';

const fullDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone: 'UTC' });

function TeachingCalendar({ classroom, date, onSelect }) {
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

  function changeMonth(offset) {
    const first = new Date(`${month}-01T00:00:00Z`);
    first.setUTCMonth(first.getUTCMonth() + offset);
    setMonth(first.toISOString().slice(0, 7));
  }

  return (
    <div id="teaching-calendar" role="group" aria-label="Lịch dạy của lớp"
      className="absolute left-0 top-full z-30 mt-1 w-full min-w-[15rem] max-w-sm rounded-lg border border-gray-200 bg-white p-3 shadow-lg">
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
              {weeks.flatMap((week, index) => week.map((day, column) => day ? (
                <button key={day} type="button" aria-label={fullDate.format(new Date(day))}
                  aria-pressed={day === date} aria-current={day === today ? 'date' : undefined}
                  onClick={() => onSelect(day)}
                  className={`min-h-9 rounded-md px-1 py-2 text-sm font-medium ${day === date ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-800 hover:bg-blue-100'}`}>
                  {Number(day.slice(8, 10))}
                </button>
              ) : <span key={`${index}-${column}`} aria-hidden="true" />))}
            </div>
          ) : <p className="py-3 text-sm text-gray-500">Tháng này lớp không có ngày dạy theo lịch.</p>}
        </>
      ) : <p className="p-1 text-sm text-gray-500">Lớp này chưa có lịch học.</p>}
    </div>
  );
}

export default function TeachingDatePicker({ classroom, date, open, onOpenChange, onSelect }) {
  const container = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function closeOutside(event) {
      if (!container.current?.contains(event.target)) onOpenChange(false);
    }
    function closeOnEscape(event) {
      if (event.key !== 'Escape') return;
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
      {open && classroom && <TeachingCalendar key={classroom._id} classroom={classroom} date={date} onSelect={day => {
        onSelect(day);
        onOpenChange(false);
        trigger.current?.focus();
      }} />}
    </div>
  );
}
