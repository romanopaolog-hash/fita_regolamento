'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bot, ChevronRight, FolderArchive } from 'lucide-react';

// Strumenti admin nell'area personale: ogni strumento con una riga di stato aggiornata.

type Status = { drafts: number | null; inQueue: number | null; questionsToday: number | null; provider: string | null };

const PROVIDER: Record<string, string> = { cloudflare: 'Cloudflare attivo', groq: 'Groq (riserva) attivo', ricerca: 'AI non disponibile: solo ricerca' };

export default function AdminTools() {
  const [status, setStatus] = useState<Status>({ drafts: null, inQueue: null, questionsToday: null, provider: null });

  useEffect(() => {
    let active = true;
    const get = (url: string) => fetch(url, { cache: 'no-store', credentials: 'same-origin' }).then(r => r.ok ? r.json() : null).catch(() => null);
    void Promise.all([get('/api/sources'), get('/api/sources/queue'), get('/api/admin/ai')]).then(([sources, queue, ai]) => {
      if (!active) return;
      setStatus({
        drafts: sources?.sources ? (sources.sources as Array<{ versions: Array<{ status: string }> }>)
          .reduce((count, source) => count + source.versions.filter(v => v.status === 'draft').length, 0) : null,
        inQueue: queue?.items ? (queue.items as Array<{ status: string }>).filter(item => item.status === 'waiting' || item.status === 'working').length : null,
        questionsToday: typeof ai?.today?.questions === 'number' ? ai.today.questions : null,
        provider: typeof ai?.today?.activeProvider === 'string' ? ai.today.activeProvider : null,
      });
    });
    return () => { active = false; };
  }, []);

  const tools = [
    {
      href: '/fonti', icon: FolderArchive, title: 'Archivio documenti ufficiali',
      text: 'Cerca i regolamenti di WT, FITA e Comitato campano, approvali e pubblicali nelle sezioni.',
      badge: status.drafts ? `${status.drafts} da revisionare` : null,
      note: status.inQueue ? `${status.inQueue} in importazione` : status.drafts === 0 ? 'Nessuna bozza in attesa' : null,
    },
    {
      href: '/assistente/gestione', icon: Bot, title: 'Assistente AI',
      text: 'Consumi, quota rimasta, fonti lette dall’assistente e archivio anonimo delle domande.',
      badge: null,
      note: [status.questionsToday !== null ? `${status.questionsToday} ${status.questionsToday === 1 ? 'domanda' : 'domande'} oggi` : null,
        status.provider ? PROVIDER[status.provider] ?? null : null].filter(Boolean).join(' · ') || null,
    },
  ];

  return (
    <section aria-labelledby="admin-tools-title" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 id="admin-tools-title" className="text-lg font-bold text-[#0B1B3D]">Strumenti admin</h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {tools.map(tool => (
          <li key={tool.href}>
            <Link href={tool.href} className="group flex h-full items-start gap-3 rounded-xl border border-slate-200 p-4 transition-colors hover:border-[#0B1B3D]/30 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1B3D]">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#0B1B3D] text-white">
                <tool.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[#0B1B3D]">{tool.title}</span>
                  {tool.badge && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">{tool.badge}</span>}
                </span>
                <span className="mt-0.5 block text-sm leading-snug text-slate-600">{tool.text}</span>
                {tool.note && <span className="mt-1.5 block text-xs font-semibold text-slate-500">{tool.note}</span>}
              </span>
              <ChevronRight className="mt-2.5 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#0B1B3D]" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
