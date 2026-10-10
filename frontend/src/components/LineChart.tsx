import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { money0, signed } from '../lib/format';
import { msgs, useT } from '../i18n';

/* Single-series bankroll line: one hue, 2px, area wash at 10%, hairline grid,
   an end marker with a surface ring and the only direct label. The starting
   bankroll gets its own reference line so above and below read at a glance,
   and the sign always rides in the text. Colours are CSS variables, so the
   dark theme needs no redraw. */

export interface LineChartProps {
  points: number[];
  base: number;
  height?: number;
  label?: string;
  xLabels?: number[];
  xLabel: (i: number) => string;
  tip: (i: number) => ReactNode;
}

export function niceTicks(min: number, max: number, count: number): number[] {
  let span = max - min;
  if (!isFinite(span) || span <= 0) span = Math.abs(max) || 1;
  let step = Math.pow(10, Math.floor(Math.log(span / count) / Math.LN10));
  const err = span / count / step;
  if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Math.round(v / step) * step);
  return ticks;
}

function useWidth(ref: React.RefObject<HTMLDivElement | null>): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => setW(el.clientWidth), 60);
    });
    ro.observe(el);
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [ref]);
  return w;
}

export function LineChart(props: LineChartProps) {
  const { points: pts, base } = props;
  const H = props.height || 240;
  const host = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const W = useWidth(host);
  const [hover, setHover] = useState<number | null>(null);
  const [tipPos, setTipPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  const n = pts.length;
  const m = { l: 58, r: W < 420 ? 70 : 92, t: 14, b: 28 };
  const iw = Math.max(40, W - m.l - m.r), ih = H - m.t - m.b;
  let lo = base, hi = base;
  pts.forEach((y) => { if (y < lo) lo = y; if (y > hi) hi = y; });
  const padV = (hi - lo) * 0.08 || Math.max(10, Math.abs(base) * 0.02);
  lo -= padV; hi += padV;
  const ticks = niceTicks(lo, hi, 4);
  lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
  const X = (i: number) => m.l + (n > 1 ? i / (n - 1) : 0.5) * iw;
  const Y = (v: number) => m.t + (1 - (v - lo) / (hi - lo)) * ih;

  useLayoutEffect(() => {
    if (hover === null) return;
    const tw = tipRef.current ? tipRef.current.offsetWidth || 180 : 180;
    const x = X(hover), y = Y(pts[hover]);
    let left = x + 14;
    if (left + tw > W) left = x - tw - 14;
    setTipPos({ left: Math.max(0, left), top: Math.max(0, Math.min(H - 90, y - 30)) });
  }, [hover, W]);

  const drawable = W > 0 && n > 0;
  let line = '';
  if (drawable) pts.forEach((y, i) => { line += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(y).toFixed(1); });
  const area = drawable ? line + 'L' + X(n - 1).toFixed(1) + ' ' + (m.t + ih) + 'L' + X(0).toFixed(1) + ' ' + (m.t + ih) + 'Z' : '';
  const xl = props.xLabels || [0, n - 1];
  const last = pts[n - 1], diff = last - base;

  function move(ev: React.PointerEvent<SVGRectElement>) {
    const svg = ev.currentTarget.ownerSVGElement;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const mx = ev.clientX - r.left;
    setHover(Math.max(0, Math.min(n - 1, Math.round((mx - m.l) / iw * (n - 1)))));
  }

  return (
    <div className="chart" ref={host} style={{ height: H }}>
      {drawable && (
        <svg width={W} height={H} role="img" aria-label={props.label || msgs().results.chartLabel}>
          {ticks.map((t) => {
            const y = Y(t).toFixed(1);
            return (
              <g key={t}>
                <line x1={m.l} x2={m.l + iw} y1={y} y2={y} style={{ stroke: 'var(--grid)' }} strokeWidth="1" />
                <text x={m.l - 8} y={y} dy="0.32em" textAnchor="end" fontSize="11" style={{ fill: 'var(--text-muted)' }} className="num">{money0(t)}</text>
              </g>
            );
          })}
          <line x1={m.l} x2={m.l + iw} y1={Y(base).toFixed(1)} y2={Y(base).toFixed(1)} style={{ stroke: 'var(--axis)' }} strokeWidth="1.5" />
          <path d={area} style={{ fill: 'var(--series-1)' }} fillOpacity="0.1" />
          <path d={line} fill="none" style={{ stroke: 'var(--series-1)' }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {xl.map((i, k) => (
            <text key={k} x={X(i).toFixed(1)} y={H - 8} textAnchor={k === 0 ? 'start' : k === xl.length - 1 ? 'end' : 'middle'} fontSize="11" style={{ fill: 'var(--text-muted)' }}>{props.xLabel(i)}</text>
          ))}
          <circle cx={X(n - 1).toFixed(1)} cy={Y(last).toFixed(1)} r="4.5" style={{ fill: 'var(--series-1)', stroke: 'var(--surface-1)' }} strokeWidth="2" />
          <text x={(X(n - 1) + 10).toFixed(1)} y={(Y(last) - 3).toFixed(1)} fontSize="12.5" fontWeight="700" style={{ fill: 'var(--text-primary)' }} className="num">{money0(last)}</text>
          <text x={(X(n - 1) + 10).toFixed(1)} y={(Y(last) + 12).toFixed(1)} fontSize="11.5" fontWeight="600" style={{ fill: diff >= 0 ? 'var(--gain-text)' : 'var(--loss-text)' }} className="num">{signed(diff)}</text>
          {hover !== null && (
            <>
              <line x1={X(hover)} x2={X(hover)} y1={m.t} y2={m.t + ih} style={{ stroke: 'var(--axis)' }} strokeWidth="1" />
              <circle cx={X(hover)} cy={Y(pts[hover])} r="5" style={{ fill: 'var(--series-1)', stroke: 'var(--surface-1)' }} strokeWidth="2" />
            </>
          )}
          <rect x={m.l} y="0" width={iw} height={H} fill="transparent" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)} />
        </svg>
      )}
      {drawable && hover !== null && (
        <div className="tip" ref={tipRef} style={{ left: tipPos.left, top: tipPos.top }}>{props.tip(hover)}</div>
      )}
    </div>
  );
}

/* The chart plus its legend, as the mockup's chartSlot rendered them. */
export function BalanceChart(props: LineChartProps) {
  const t = useT();
  return (
    <>
      <LineChart {...props} />
      <div className="chart-legend">
        <span><i></i>{t.results.balanceAfterBet}</span>
        <span><i className="base"></i>{t.results.startingBankroll(money0(props.base))}</span>
      </div>
    </>
  );
}

export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <svg width="100%" height="54"></svg>;
  let lo = Math.min(...values), hi = Math.max(...values);
  if (hi === lo) { hi += 1; lo -= 1; }
  const n = values.length;
  const pts = values.map((v, i) => (i / (n - 1) * 100).toFixed(2) + ',' + (4 + (1 - (v - lo) / (hi - lo)) * 46).toFixed(2));
  return (
    <svg width="100%" height="54" viewBox="0 0 100 54" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={'0,54 ' + pts.join(' ') + ' 100,54'} fill="rgba(255,255,255,0.12)" />
      <polyline points={pts.join(' ')} fill="none" stroke="#fff" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
