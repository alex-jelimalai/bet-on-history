import { niceTicks } from '../../components/LineChart';
import { money0, signed } from '../../lib/format';
import { useT } from '../../i18n';

/* The bankroll line as fixed-size SVG, for the prerendered page: the
   interactive LineChart measures its host, which has no width before the
   browser lays it out, so a crawler or a reader without JavaScript would see
   nothing. Same marks as LineChart: one hue, 2px line, 10% area wash, a
   hairline grid, the starting bankroll as its own reference line, an end
   marker with a surface ring and the final figure as the one direct label,
   sign included. Colours are the CSS tokens, so dark mode needs no redraw. */
const W = 640, H = 240;
const M = { l: 58, r: 92, t: 14, b: 28 };

export function EquityStatic({ points, base, xEnd }: { points: number[]; base: number; xEnd: string }) {
  const t = useT();
  const n = points.length;
  if (n === 0) return null;
  const iw = W - M.l - M.r, ih = H - M.t - M.b;
  let lo = base, hi = base;
  points.forEach((y) => { if (y < lo) lo = y; if (y > hi) hi = y; });
  const pad = (hi - lo) * 0.08 || Math.max(10, Math.abs(base) * 0.02);
  lo -= pad; hi += pad;
  const ticks = niceTicks(lo, hi, 4);
  lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
  const X = (i: number) => M.l + (n > 1 ? i / (n - 1) : 0.5) * iw;
  const Y = (v: number) => M.t + (1 - (v - lo) / (hi - lo)) * ih;
  let line = '';
  points.forEach((y, i) => { line += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(y).toFixed(1); });
  const area = line + 'L' + X(n - 1).toFixed(1) + ' ' + (M.t + ih) + 'L' + X(0).toFixed(1) + ' ' + (M.t + ih) + 'Z';
  const last = points[n - 1], diff = last - base;
  return (
    <div className="chart chart-static">
      <svg viewBox={'0 0 ' + W + ' ' + H} width="100%" role="img" aria-label={t.results.chartLabel}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={M.l + iw} y1={Y(v).toFixed(1)} y2={Y(v).toFixed(1)} style={{ stroke: 'var(--grid)' }} strokeWidth="1" />
            <text x={M.l - 8} y={Y(v).toFixed(1)} dy="0.32em" textAnchor="end" fontSize="11" style={{ fill: 'var(--text-muted)' }} className="num">{money0(v)}</text>
          </g>
        ))}
        <line x1={M.l} x2={M.l + iw} y1={Y(base).toFixed(1)} y2={Y(base).toFixed(1)} style={{ stroke: 'var(--axis)' }} strokeWidth="1.5" />
        <path d={area} style={{ fill: 'var(--series-1)' }} fillOpacity="0.1" />
        <path d={line} fill="none" style={{ stroke: 'var(--series-1)' }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <text x={X(0).toFixed(1)} y={H - 8} textAnchor="start" fontSize="11" style={{ fill: 'var(--text-muted)' }}>{t.results.start}</text>
        <text x={X(n - 1).toFixed(1)} y={H - 8} textAnchor="end" fontSize="11" style={{ fill: 'var(--text-muted)' }}>{xEnd}</text>
        <circle cx={X(n - 1).toFixed(1)} cy={Y(last).toFixed(1)} r="4.5" style={{ fill: 'var(--series-1)', stroke: 'var(--surface-1)' }} strokeWidth="2" />
        <text x={(X(n - 1) + 10).toFixed(1)} y={(Y(last) - 3).toFixed(1)} fontSize="12.5" fontWeight="700" style={{ fill: 'var(--text-primary)' }} className="num">{money0(last)}</text>
        <text x={(X(n - 1) + 10).toFixed(1)} y={(Y(last) + 12).toFixed(1)} fontSize="11.5" fontWeight="600" style={{ fill: diff >= 0 ? 'var(--gain-text)' : 'var(--loss-text)' }} className="num">{signed(diff)}</text>
      </svg>
    </div>
  );
}
