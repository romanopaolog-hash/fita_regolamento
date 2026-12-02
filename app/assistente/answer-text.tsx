import type { ReactNode } from 'react';

// Testo delle risposte dell'AI: paragrafi, elenchi puntati e numerati, grassetto e
// riferimenti alle fonti [n] come piccoli numeri cliccabili. Nessun HTML dal modello.

type Block =
  | { type: 'p'; lines: string[] }
  | { type: 'ul' | 'ol'; items: string[]; start: number }
  | { type: 'h'; text: string };

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  const flush = () => { if (current) blocks.push(current); current = null; };
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*•–]\s+(.*)$/);
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    const heading = line.match(/^\s*#{1,4}\s+(.*)$/);
    if (!line.trim()) { flush(); continue; }
    if (heading) { flush(); blocks.push({ type: 'h', text: heading[1] }); continue; }
    if (bullet) {
      if (current?.type !== 'ul') { flush(); current = { type: 'ul', items: [], start: 1 }; }
      current.items.push(bullet[1]);
      continue;
    }
    if (numbered) {
      if (current?.type !== 'ol') { flush(); current = { type: 'ol', items: [], start: Number(numbered[1]) || 1 }; }
      current.items.push(numbered[2]);
      continue;
    }
    // Riga che continua la voce precedente di un elenco
    if ((current?.type === 'ul' || current?.type === 'ol') && /^\s{2,}/.test(raw)) {
      current.items[current.items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    if (current?.type !== 'p') { flush(); current = { type: 'p', lines: [] }; }
    current.lines.push(line.trim());
  }
  flush();
  return blocks;
}

/** Grassetto, corsivo e riferimenti [n]. */
function inline(text: string, maxRef: number, anchor: (n: number) => string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\[\d{1,2}\]|\*[^*\s][^*]*\*)/g);
  return parts.map((part, index) => {
    const ref = part.match(/^\[(\d{1,2})\]$/);
    if (ref && Number(ref[1]) >= 1 && Number(ref[1]) <= maxRef) {
      return (
        <a key={index} href={`#${anchor(Number(ref[1]))}`} aria-label={`Fonte ${ref[1]}`}
          className="mx-0.5 inline-flex h-[18px] min-w-[18px] -translate-y-px items-center justify-center rounded bg-slate-100 px-1 align-middle text-[11px] font-semibold text-[#0B1B3D] no-underline hover:bg-slate-200">
          {ref[1]}
        </a>
      );
    }
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={index} className="font-semibold text-[#0B1B3D]">{part.slice(2, -2)}</strong>;
    if (/^\*[^*\s][^*]*\*$/.test(part)) return <em key={index}>{part.slice(1, -1)}</em>;
    return part;
  });
}

export default function AnswerText({ text, sources, anchor }: { text: string; sources: number; anchor: (n: number) => string }) {
  return (
    <div className="space-y-3 text-[15px] leading-7 text-slate-800">
      {parse(text).map((block, index) => {
        if (block.type === 'h') return <p key={index} className="font-semibold text-[#0B1B3D]">{inline(block.text, sources, anchor)}</p>;
        if (block.type === 'p') return <p key={index}>{inline(block.lines.join(' '), sources, anchor)}</p>;
        const List = block.type;
        return (
          <List key={index} start={block.type === 'ol' ? block.start : undefined}
            className={`space-y-1.5 pl-5 marker:text-slate-400 ${block.type === 'ul' ? 'list-disc' : 'list-decimal marker:font-semibold'}`}>
            {block.items.map((item, itemIndex) => <li key={itemIndex} className="pl-1">{inline(item, sources, anchor)}</li>)}
          </List>
        );
      })}
    </div>
  );
}
