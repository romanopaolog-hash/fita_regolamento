import { Suspense } from 'react';
import SourcesCenter from './sources-center';

export const metadata = { title: 'Documenti ufficiali · Portale Arbitrale' };

export default function SourcesPage() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-5xl p-6 text-sm text-slate-600">Caricamento documenti…</main>}>
      <SourcesCenter />
    </Suspense>
  );
}
