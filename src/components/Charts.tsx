import { useState } from 'react';

export interface DailySeriesPoint {
  date: string;
  label: string;
  present: number;
  absent: number;
  onLeave: number;
  late: number;
  avgHours: number;
}

export function AttendanceTrendChart({ data }: { data: DailySeriesPoint[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data.length) {
    return (
      <div className="h-64 flex items-center justify-center text-sm text-slate-500">
        No attendance analytics available yet.
      </div>
    );
  }

  const maxTotal = Math.max(
    1,
    ...data.map((d) => d.present + d.onLeave + d.absent)
  );
  const chartHeight = 190;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#0F294A]" />
            Present
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" />
            On Leave
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
            Absent
          </span>
        </div>
        {hoveredIdx !== null && data[hoveredIdx] && (
          <div className="text-xs font-mono tabular-nums text-slate-700 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-md">
            {data[hoveredIdx].label}: {data[hoveredIdx].present} present ·{' '}
            {data[hoveredIdx].onLeave} leave · {data[hoveredIdx].absent} absent ·{' '}
            {data[hoveredIdx].avgHours.toFixed(1)}h avg
          </div>
        )}
      </div>

      <div className="relative h-56 flex items-end gap-2 sm:gap-3 pt-4 pb-6 border-b border-slate-200">
        {data.map((d, idx) => {
          const presentH = Math.round((d.present / maxTotal) * chartHeight);
          const leaveH = Math.round((d.onLeave / maxTotal) * chartHeight);
          const absentH = Math.round((d.absent / maxTotal) * chartHeight);
          const isHovered = hoveredIdx === idx;

          return (
            <div
              key={d.date}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer"
            >
              <div
                className={`w-full max-w-[36px] flex flex-col-reverse rounded-t overflow-hidden transition-opacity ${
                  isHovered ? 'opacity-100 ring-2 ring-[#2563EB]/30' : 'opacity-90'
                }`}
              >
                {presentH > 0 && (
                  <div
                    style={{ height: `${presentH}px` }}
                    className="w-full bg-[#0F294A]"
                    title={`Present: ${d.present}`}
                  />
                )}
                {leaveH > 0 && (
                  <div
                    style={{ height: `${leaveH}px` }}
                    className="w-full bg-orange-500"
                    title={`On Leave: ${d.onLeave}`}
                  />
                )}
                {absentH > 0 && (
                  <div
                    style={{ height: `${absentH}px` }}
                    className="w-full bg-red-500"
                    title={`Absent: ${d.absent}`}
                  />
                )}
              </div>
              <span className="mt-2 text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WorkingHoursBarChart({
  items,
}: {
  items: Array<{ label: string; todayHours: number; yesterdayHours: number }>;
}) {
  const maxHours = Math.max(8, ...items.flatMap((i) => [i.todayHours, i.yesterdayHours]));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#2563EB]" />
          Today Hours
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" />
          Yesterday Hours
        </span>
      </div>

      <div className="space-y-3">
        {items.map((item) => {
          const todayPct = Math.min(100, Math.round((item.todayHours / maxHours) * 100));
          const yestPct = Math.min(100, Math.round((item.yesterdayHours / maxHours) * 100));
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800 truncate">{item.label}</span>
                <span className="font-mono tabular-nums text-slate-600 shrink-0">
                  {item.todayHours.toFixed(1)}h today · {item.yesterdayHours.toFixed(1)}h yesterday
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#2563EB] rounded-full transition-all duration-300"
                    style={{ width: `${todayPct}%` }}
                  />
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-400 rounded-full transition-all duration-300"
                    style={{ width: `${yestPct}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WorkforceDonutChart({
  segments,
  centerLabel,
  centerValue,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  centerLabel: string;
  centerValue: string | number;
}) {
  const total = Math.max(
    1,
    segments.reduce((sum, s) => sum + s.value, 0)
  );
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="#F1F5F9"
            strokeWidth="16"
          />
          {segments.map((seg) => {
            if (seg.value <= 0) return null;
            const dash = (seg.value / total) * circumference;
            const strokeDashoffset = -offset;
            offset += dash;
            return (
              <circle
                key={seg.label}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="16"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={strokeDashoffset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {centerValue}
          </span>
          <span className="text-[11px] text-slate-500">{centerLabel}</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {segments.map((seg) => (
          <div
            key={seg.label}
            className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5 last:border-b-0"
          >
            <div className="flex items-center gap-2 text-slate-700">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: seg.color }}
              />
              <span>{seg.label}</span>
            </div>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {seg.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AttendancePercentageChart({
  overallRate,
  presentPct,
  onLeavePct,
  absentPct,
  totalTrackedRecords,
  dailyRates,
}: {
  overallRate: number;
  presentPct: number;
  onLeavePct: number;
  absentPct: number;
  totalTrackedRecords: number;
  dailyRates: Array<{
    date: string;
    label: string;
    attendanceRate: number;
    presentCount: number;
    totalCount: number;
  }>;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, overallRate));
  const strokeDash = (clamped / 100) * circumference;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-5">
        <div className="relative w-28 h-28 shrink-0">
          <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90">
            <circle cx="56" cy="56" r={radius} fill="none" stroke="#E2E8F0" strokeWidth="11" />
            <circle
              cx="56"
              cy="56"
              r={radius}
              fill="none"
              stroke="#2563EB"
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={`${strokeDash} ${circumference - strokeDash}`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-display text-xl font-bold text-slate-900 font-mono tabular-nums">
              {overallRate.toFixed(0)}%
            </span>
            <span className="text-[10px] text-slate-500">Attendance</span>
          </div>
        </div>

        <div className="flex-1 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600">Tracked Records</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {totalTrackedRecords} entries
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
            {presentPct > 0 && (
              <div
                className="h-full bg-[#2563EB]"
                style={{ width: `${presentPct}%` }}
                title={`Present: ${presentPct}%`}
              />
            )}
            {onLeavePct > 0 && (
              <div
                className="h-full bg-amber-500"
                style={{ width: `${onLeavePct}%` }}
                title={`On Leave: ${onLeavePct}%`}
              />
            )}
            {absentPct > 0 && (
              <div
                className="h-full bg-red-500"
                style={{ width: `${absentPct}%` }}
                title={`Absent: ${absentPct}%`}
              />
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 text-slate-700">
              <span className="w-2 h-2 rounded-xs bg-[#2563EB] shrink-0" />
              <span>Present {presentPct.toFixed(1)}%</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-700">
              <span className="w-2 h-2 rounded-xs bg-amber-500 shrink-0" />
              <span>Leave {onLeavePct.toFixed(1)}%</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-700">
              <span className="w-2 h-2 rounded-xs bg-red-500 shrink-0" />
              <span>Absent {absentPct.toFixed(1)}%</span>
            </div>
          </div>
        </div>
      </div>

      {dailyRates.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 min-h-[20px]">
            <span className="text-[11px] font-semibold text-slate-600">
              Daily Attendance Percentage (Recent Working Days)
            </span>
            {hoveredIdx !== null && dailyRates[hoveredIdx] && (
              <span className="text-[11px] font-mono tabular-nums text-slate-700 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                {dailyRates[hoveredIdx].label}: {dailyRates[hoveredIdx].attendanceRate}% (
                {dailyRates[hoveredIdx].presentCount}/{dailyRates[hoveredIdx].totalCount})
              </span>
            )}
          </div>
          <div className="h-32 flex items-end gap-1.5 pt-3 pb-5 border-b border-slate-200">
            {dailyRates.map((pt, idx) => {
              const barH = Math.max(6, Math.round((pt.attendanceRate / 100) * 84));
              return (
                <div
                  key={pt.date}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="flex-1 flex flex-col items-center justify-end h-full cursor-pointer group"
                >
                  <span className="text-[9px] font-mono tabular-nums text-slate-500 mb-1">
                    {pt.attendanceRate}%
                  </span>
                  <div
                    style={{ height: `${barH}px` }}
                    className={`w-full max-w-[26px] rounded-t transition-colors ${
                      pt.attendanceRate >= 85
                        ? 'bg-[#2563EB] group-hover:bg-[#1D4ED8]'
                        : pt.attendanceRate >= 50
                        ? 'bg-amber-500 group-hover:bg-amber-600'
                        : 'bg-red-500 group-hover:bg-red-600'
                    }`}
                  />
                  <span className="mt-1.5 text-[10px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {pt.label.split(' ')[1]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

