import { Suspense } from 'react';
import AssistantChat from './assistant-chat';

export const metadata = { title: 'Assistente AI · FITA Regolamento' };

export default function AssistantPage() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-3xl p-6 text-sm text-slate-600">Caricamento assistente…</main>}>
      <AssistantChat />
    </Suspense>
  );
}
