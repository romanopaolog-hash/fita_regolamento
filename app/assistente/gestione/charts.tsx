'use client';

import { useState } from 'react';

// Grafici del pannello AI: SVG semplici, una sola scala, valori al passaggio del mouse (o al tocco).
// Colori categoriali nell'ordine fisso della palette di riferimento (blu, arancio, acqua, giallo).

export type DayPoint = {
  day: string; questions: number; answered: number; notFound: number; searchMode: number; limitReached: number;
  cloudflareNeurons: number; groqCalls: number;
};

const OUTCOMES = [
  { key: 'answered', label: 'Con risposta', color: '#2a78d6' },
  { key: 'notFound', label: 'Non trovata', color: '#eb6834' },
  { key: 'searchMode', label: 'Solo ricerca', color: '#1baf7a' },
  { key: 'limitReached', label: 'Limite utente', color: '#eda100' },
] as const;

const W = 560;
const H = 240;
const PAD = { top: 18, right: 12, bottom: 32, left: 52 };
const plotW = W - PAD.left - PAD.right;
const plotH = H - PAD.top - PAD.bottom;

const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });

/** Massimo "tondo" per l'asse, e 4 tacche. */
function niceScale(max: number) {
  if (max <= 0) return { top: 4, ticks: [0, 1, 2, 3, 4] };
  const step = 10 ** Math.floor(Math.log10(max / 4));
  const unit = [1, 2, 2.5, 5, 10].map(m => m * step).find(m => m * 4 >= max) ?? step * 10;
  const top = Math.max(unit * 4, 1);
  return { top, ticks: [0, 1, 2, 3, 4].map(i => (top / 4) * i) };
}

function Frame({ ticks, top, days, children, hover, setHover, tooltip }: {
  ticks: number[]; top: number; days: string[]; children: React.ReactNode;
  hover: number | null; setHover: (index: number | null) => void; tooltip: React.ReactNode;
}) {
  const band = plotW / days.length;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-hidden="true">
        {ticks.map(tick => {
          const y = PAD.top + plotH - (tick / top) * plotH;
          return (
            <g key={tick}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} stroke="#e2e8f0" strokeWidth={1} />
              <text x={PAD.left - 6} y={y + 4} textAnchor="end" fontSize={15} fill="#64748b">{tick.toLocaleString('it-IT')}</text>
            </g>
          );
        })}
        {hover !== null && <rect x={PAD.left + hover * band} y={PAD.top} width={band} height={plotH} fill="#0B1B3D" opacity={0.06} />}
        {children}
        {days.map((day, index) => (index % 2 === days.length % 2 ? null : (
          <text key={day} x={PAD.left + index * band + band / 2} y={H - 8} textAnchor="middle" fontSize={15} fill="#64748b">{dayLabel(day)}</text>
        )))}
        {days.map((day, index) => (
          <rect key={`hit-${day}`} x={PAD.left + index * band} y={PAD.top} width={band} height={plotH} fill="transparent"
            onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)} onClick={() => setHover(index)} />
        ))}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-1 min-w-48 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md"
          style={{ left: `${Math.min(70, Math.max(0, ((PAD.left + hover * band) / W) * 100 - 5))}%` }}>
          <p className="font-semibold text-slate-800">{dayLabel(days[hover])}</p>
          {tooltip}
        </div>
      )}
    </div>
  );
}

/** Neuroni Cloudflare consumati al giorno, con la quota gratuita come riferimento. */
export function NeuronsChart({ data, quota }: { data: DayPoint[]; quota: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = [...data].reverse();
  const max = Math.max(...days.map(d => d.cloudflareNeurons), 1);
  const showQuota = max > quota * 0.5;
  const { top, ticks } = niceScale(showQuota ? Math.max(max, quota) : max);
  const band = plotW / days.length;
  const barW = Math.max(4, band * 0.6);
  const quotaY = PAD.top + plotH - (quota / top) * plotH;
  const point = hover !== null ? days[hover] : null;
  return (
    <figure>
      <figcaption className="mb-1 text-sm font-semibold text-[#0B1B3D]">Neuroni Cloudflare consumati al giorno</figcaption>
      <Frame ticks={ticks} top={top} days={days.map(d => d.day)} hover={hover} setHover={setHover}
        tooltip={point && <p className="text-slate-600">{point.cloudflareNeurons.toLocaleString('it-IT')} neuroni ({Math.round((point.cloudflareNeurons / quota) * 100)}% della quota) · {point.groqCalls} chiamate a Groq</p>}>
        {days.map((d, index) => {
          const h = (d.cloudflareNeurons / top) * plotH;
          if (h <= 0) return null;
          const x = PAD.left + index * band + (band - barW) / 2;
          const y = PAD.top + plotH - h;
          const r = Math.min(4, barW / 2, h);
          return <path key={d.day} fill="#2a78d6" d={`M${x},${PAD.top + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${PAD.top + plotH} Z`} />;
        })}
        {showQuota && (
          <g>
            <line x1={PAD.left} x2={W - PAD.right} y1={quotaY} y2={quotaY} stroke="#334155" strokeWidth={1.5} strokeDasharray="4 4" />
            <text x={W - PAD.right} y={quotaY - 4} textAnchor="end" fontSize={15} fill="#334155">quota gratuita {quota.toLocaleString('it-IT')}</text>
          </g>
        )}
      </Frame>
      {!showQuota && <p className="text-xs text-slate-500">La quota gratuita è di {quota.toLocaleString('it-IT')} neuroni al giorno: il consumo è ben al di sotto.</p>}
    </figure>
  );
}

/** Domande al giorno, divise per esito (barre impilate). */
export function QuestionsChart({ data }: { data: DayPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = [...data].reverse();
  const totals = days.map(d => OUTCOMES.reduce((sum, o) => sum + d[o.key], 0));
  const { top, ticks } = niceScale(Math.max(...totals, 1));
  const band = plotW / days.length;
  const barW = Math.max(4, band * 0.6);
  const point = hover !== null ? days[hover] : null;
  return (
    <figure>
      <figcaption className="mb-1 text-sm font-semibold text-[#0B1B3D]">Domande al giorno per esito</figcaption>
      <ul className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700" aria-label="Legenda">
        {OUTCOMES.map(o => (
          <li key={o.key} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: o.color }} />{o.label}</li>
        ))}
      </ul>
      <Frame ticks={ticks} top={top} days={days.map(d => d.day)} hover={hover} setHover={setHover}
        tooltip={point && (
          <ul className="space-y-0.5 text-slate-600">
            {OUTCOMES.map(o => <li key={o.key}><span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: o.color }} />{o.label}: <strong className="text-slate-800">{point[o.key]}</strong></li>)}
          </ul>
        )}>
        {days.map((d, index) => {
          const x = PAD.left + index * band + (band - barW) / 2;
          let base = PAD.top + plotH;
          const parts = OUTCOMES.filter(o => d[o.key] > 0);
          return parts.map((o, i) => {
            const h = (d[o.key] / top) * plotH;
            const y = base - h;
            const isTop = i === parts.length - 1;
            const gap = i > 0 ? 2 : 0; // 2px di separazione tra i segmenti
            const r = isTop ? Math.min(4, barW / 2, h - gap) : 0;
            const path = `M${x},${base - gap} V${y + r} ${r ? `Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r}` : `H${x + barW}`} V${base - gap} Z`;
            base = y;
            return h - gap > 0 ? <path key={`${d.day}-${o.key}`} d={path} fill={o.color} /> : null;
          });
        })}
      </Frame>
    </figure>
  );
}
