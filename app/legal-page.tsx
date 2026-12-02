import Link from 'next/link';
import type { ReactNode } from 'react';

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#F4F6F9] px-4 py-8 text-slate-800">
      <article className="mx-auto max-w-3xl space-y-5 rounded-xl border border-slate-200 bg-white p-5 text-sm leading-relaxed shadow-sm sm:p-8">
        <Link href="/" className="text-xs font-semibold text-blue-700 underline">← Torna al portale</Link>
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#0B1B3D]">{title}</h1>
          <p className="text-xs text-slate-600">Versione del {updated}</p>
        </header>
        {children}
        <footer className="border-t border-slate-200 pt-4 text-xs text-slate-600">
          <Link href="/privacy" className="underline">Informativa privacy</Link>{' · '}
          <Link href="/termini" className="underline">Termini d’uso</Link>
        </footer>
      </article>
    </main>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-[#0B1B3D]">{title}</h2>
      {children}
    </section>
  );
}
