import { Suspense } from 'react';
import AiDashboard from './ai-dashboard';

export const metadata = { title: 'Assistente AI: consumi e stato · Portale Arbitrale' };

export default function AiDashboardPage() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-5xl p-6 text-sm text-slate-600">Caricamento…</main>}>
      <AiDashboard />
    </Suspense>
  );
}
