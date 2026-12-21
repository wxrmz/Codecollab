"use client";

import { useLayoutEffect, useMemo, useRef } from "react";

const GLYPHS = [" ", "·", ":", "+", "*", "#"];
const shift = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function ActivityMap({ days }: { days: Record<string, number> }) {
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const el = scroller.current; if (el) el.scrollLeft = el.scrollWidth; }, []);
  const { weeks, months, total, current, longest, cuts } = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const start = shift(today, -364);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const counts = Object.values(days).filter((n) => n > 0).sort((a, b) => a - b);
    const q = (p: number) => counts[Math.min(counts.length - 1, Math.floor(p * counts.length))] ?? 1;
    const cuts = [q(0.25), q(0.5), q(0.75), q(0.9)];
    const level = (n: number) => (n <= 0 ? 0 : 1 + cuts.filter((c) => n > c).length);

    const weeks: { date: Date; n: number; lvl: number; future: boolean }[][] = [];
    const months: { col: number; label: string }[] = [];
    let total = 0, run = 0, longest = 0;
    for (let w = 0, d = new Date(start); d <= today; w++) {
      const col: (typeof weeks)[number] = [];
      for (let i = 0; i < 7; i++, d = shift(d, 1)) {
        const future = d > today;
        const n = future ? 0 : days[key(d)] ?? 0;
        if (!future) { total += n; run = n > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
        if (d.getDate() === 1 || (w === 0 && i === 0)) months.push({ col: w, label: d.toLocaleDateString("en-GB", { month: "short" }) });
        col.push({ date: d, n, lvl: level(n), future });
      }
      weeks.push(col);
    }
    let current = 0;
    for (let d = (days[key(today)] ?? 0) > 0 ? today : shift(today, -1); (days[key(d)] ?? 0) > 0; d = shift(d, -1)) current++;
    return { weeks, months: months.filter((m, i, a) => i === 0 || m.col - a[i - 1].col >= 3), total, current, longest, cuts };
  }, [days]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <p className="text-[15.5px] text-editor-muted"><span className="text-[26px] font-semibold text-editor-text tabular-nums mr-1.5">{total}</span>contributions in the last year</p>
        <dl className="flex gap-6 text-[14.5px]">
          <div><dt className="text-editor-muted">Current streak</dt><dd className="font-semibold tabular-nums">{current} day{current === 1 ? "" : "s"}</dd></div>
          <div><dt className="text-editor-muted">Longest streak</dt><dd className="font-semibold tabular-nums">{longest} day{longest === 1 ? "" : "s"}</dd></div>
        </dl>
      </div>
      <div ref={scroller} className="mt-5 overflow-x-auto no-scrollbar -mx-1 px-1">
        <div className="inline-block font-mono text-[13px] leading-none select-none" role="img" aria-label={`${total} contributions in the last year`}>
          <div className="relative h-5 ml-8 text-[11.5px] text-editor-faint font-sans">
            {months.map((m) => <span key={`${m.col}-${m.label}`} className="absolute top-0" style={{ left: m.col * 14 }}>{m.label}</span>)}
          </div>
          <div className="flex">
            <div className="w-8 flex flex-col text-[11px] text-editor-faint font-sans">
              {["Mon", "", "Wed", "", "Fri", "", ""].map((d, i) => <span key={i} className="h-[14px] leading-[14px]">{d}</span>)}
            </div>
            {weeks.map((col, w) => (
              <div key={w} className="flex flex-col">
                {col.map((c) => (
                  <span key={c.date.getTime()} title={c.future ? undefined : `${c.n} on ${c.date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}`}
                    className={`w-[14px] h-[14px] flex items-center justify-center rounded-[3px] transition-colors duration-150 ${c.future ? "" : "hover:bg-white/10"}`}
                    style={{ color: c.lvl === 0 ? "#3a3a3a" : `rgba(245,245,245,${0.35 + c.lvl * 0.13})` }}>
                    {c.future ? "" : c.lvl === 0 ? "." : GLYPHS[c.lvl]}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <div className="mt-3 ml-8 flex items-center gap-2 text-[11.5px] text-editor-faint font-sans">
            Less
            {GLYPHS.map((g, i) => (
              <span key={i} className="w-[14px] h-[14px] flex items-center justify-center font-mono text-[13px]" title={i === 0 ? "none" : `more than ${i === 1 ? 0 : cuts[i - 2]}`}
                style={{ color: i === 0 ? "#3a3a3a" : `rgba(245,245,245,${0.35 + i * 0.13})` }}>{i === 0 ? "." : g}</span>
            ))}
            More
          </div>
        </div>
      </div>
    </div>
  );
}
