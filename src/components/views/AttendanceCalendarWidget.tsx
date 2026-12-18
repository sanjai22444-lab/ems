import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { AttendanceRecord, Holiday } from '../../types/ems';

export function AttendanceCalendarWidget({
  records,
  holidays,
}: {
  records: AttendanceRecord[];
  holidays: Holiday[];
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-indexed

  const firstDayOfMonth = new Date(year, month, 1);
  const startDayOfWeek = firstDayOfMonth.getDay(); // 0 = Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthLabel = firstDayOfMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const recordByDate = new Map<string, AttendanceRecord>();
  for (const r of records) {
    recordByDate.set(r.date, r);
  }
  const holidayByDate = new Map<string, Holiday>();
  for (const h of holidays) {
    holidayByDate.set(h.date, h);
  }

  const prevMonth = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const cells: Array<{ day: number | null; dateStr?: string }> = [];
  for (let i = 0; i < startDayOfWeek; i++) {
    cells.push({ day: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(month + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    cells.push({ day: d, dateStr: `${year}-${mm}-${dd}` });
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Attendance Calendar
          </h3>
          <p className="text-xs text-slate-500">
            Daily check-in status, working hours, and observed company holidays
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prevMonth}
            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold text-slate-900 min-w-[120px] text-center">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={nextMonth}
            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-4 flex-wrap text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
          Working / Present
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" />
          Checked Out
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" />
          On Leave
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
          Absent
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" />
          Holiday
        </span>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-500">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((cell, idx) => {
          if (!cell.day || !cell.dateStr) {
            return <div key={`empty-${idx}`} className="h-16 rounded-lg bg-slate-50/50" />;
          }
          const rec = recordByDate.get(cell.dateStr);
          const hol = holidayByDate.get(cell.dateStr);
          const dow = (startDayOfWeek + cell.day - 1) % 7;
          const isWeekend = dow === 0 || dow === 6;

          let toneClass = 'bg-white border-slate-200 text-slate-700';
          let subText = isWeekend ? 'Weekend' : '';

          if (hol) {
            toneClass = 'bg-indigo-50 border-indigo-200 text-indigo-900';
            subText = hol.name;
          } else if (rec) {
            if (rec.status === 'working') {
              toneClass = 'bg-emerald-50 border-emerald-200 text-emerald-900';
              subText = 'Working';
            } else if (rec.status === 'checked_out') {
              toneClass = 'bg-blue-50 border-blue-200 text-blue-900';
              subText = `${rec.totalHours.toFixed(1)}h`;
            } else if (rec.status === 'on_leave') {
              toneClass = 'bg-orange-50 border-orange-200 text-orange-900';
              subText = 'On Leave';
            } else if (rec.status === 'absent') {
              toneClass = 'bg-red-50 border-red-200 text-red-900';
              subText = 'Absent';
            }
          } else if (isWeekend) {
            toneClass = 'bg-slate-50 border-slate-100 text-slate-400';
          }

          return (
            <div
              key={cell.dateStr}
              className={`h-16 p-1.5 rounded-lg border flex flex-col justify-between text-left ${toneClass}`}
            >
              <span className="text-xs font-mono tabular-nums font-semibold">{cell.day}</span>
              {subText && (
                <span className="text-[10px] font-medium truncate" title={subText}>
                  {subText}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
