'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, Bot, FileText, Gauge, Mic, Send, Square } from 'lucide-react';
import { useUser } from '../../lib/portal-auth';

// Assistente AI: domande sui documenti ufficiali, risposte solo con citazioni verificate.
// La conversazione resta solo in questa pagina: non viene salvata.

type Citation = { n: number; kind?: 'article' | 'document'; title: string; url: string; excerpt: string; section?: string; versionLabel?: string; page?: number };

/** Etichetta della fonte: articolo del portale (sezione) o documento ufficiale (versione e pagina). */
const citationLabel = (c: Citation) => c.kind === 'article'
  ? `[${c.n}] ${c.title} (articolo, sezione ${c.section})`
  : `[${c.n}] ${c.title} (${c.versionLabel}), pagina ${c.page}`;
type Reply =
  | { kind: 'answer'; text: string; citations: Citation[]; provider: string; remaining?: number }
  | { kind: 'not_found'; text: string; remaining?: number }
  | { kind: 'search'; text: string; citations: Citation[]; remaining?: number }
  | { kind: 'error'; text: string };
type Turn = { question: string; reply: Reply | null };

const MAX_SECONDS = 60;

function preferredAudioType() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

export default function AssistantChat() {
  const { isLoaded, user } = useUser();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bottom = useRef<HTMLDivElement | null>(null);
  const isAdmin = user?.publicMetadata.role === 'admin';

  useEffect(() => {
    if (isLoaded && !user) window.location.assign('/sign-in');
  }, [isLoaded, user]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [turns]);

  const ask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = question.trim();
    if (text.length < 3 || busy) return;
    setBusy(true);
    setQuestion('');
    setTurns(current => [...current, { question: text, reply: null }]);
    const response = await fetch('/api/chat', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: text }),
    }).catch(() => null);
    const result = await response?.json().catch(() => null) as (Reply & { error?: string }) | null;
    const reply: Reply = response?.ok && result
      ? result
      : { kind: 'error', text: result?.error || 'Connessione non riuscita. Riprova.' };
    setTurns(current => current.map((turn, index) => index === current.length - 1 ? { ...turn, reply } : turn));
    setBusy(false);
  };

  const stopRecording = () => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    recorder.current?.stop();
  };

  const startRecording = async () => {
    setMicError('');
    const type = preferredAudioType();
    if (!navigator.mediaDevices?.getUserMedia || !type) {
      setMicError('Questo browser non permette la dettatura. Scrivi la domanda.');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setMicError('Permesso del microfono negato. Puoi abilitarlo dalle impostazioni del browser.');
      return;
    }
    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32_000 });
    media.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    media.onstop = async () => {
      stream.getTracks().forEach(track => track.stop());
      setRecording(false);
      const audio = new Blob(chunks, { type: type.split(';')[0] });
      if (audio.size < 1000) return;
      setTranscribing(true);
      const form = new FormData();
      form.append('audio', audio, 'dettatura');
      const response = await fetch('/api/chat/transcribe', { method: 'POST', credentials: 'same-origin', body: form }).catch(() => null);
      const result = await response?.json().catch(() => null) as { text?: string; error?: string } | null;
      if (response?.ok && result?.text) setQuestion(current => `${current ? `${current} ` : ''}${result.text}`.slice(0, 500));
      else setMicError(result?.error || 'Trascrizione non riuscita. Scrivi la domanda.');
      setTranscribing(false);
    };
    recorder.current = media;
    media.start();
    setRecording(true);
    stopTimer.current = setTimeout(() => media.state === 'recording' && media.stop(), MAX_SECONDS * 1000);
  };

  if (!isLoaded || !user) return <main className="mx-auto w-full max-w-3xl p-6 text-sm text-slate-600">Caricamento assistente…</main>;

  return (
    <main className="flex min-h-screen flex-col bg-[#F4F6F9] text-slate-800">
      <header className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="h-6 w-6 text-[#A60F2D]" aria-hidden="true" />
            <h1 className="text-lg font-black text-[#0B1B3D]">Assistente AI</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <Link href="/assistente/gestione" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50">
                <Gauge className="h-4 w-4" aria-hidden="true" /> Consumi e stato
              </Link>
            )}
            <Link href="/" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#0B1B3D] px-3 text-sm font-bold text-white hover:bg-slate-800">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Portale
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-4">
        <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
          <strong>Stai parlando con un sistema di intelligenza artificiale.</strong> Risponde solo con gli articoli del portale e i documenti ufficiali pubblicati nelle sezioni, e cita sempre la fonte.
          Le risposte possono contenere errori: <strong>fa fede il testo ufficiale</strong>. Non inserire dati personali.
          Domande e audio sono elaborati da Cloudflare (e, se serve, da Groq). L’audio non viene conservato; domande e risposte sono conservate <strong>in forma anonima</strong> per 180 giorni, per migliorare i contenuti del portale.{' '}
          <Link href="/privacy" className="font-semibold underline">Informativa</Link>.
        </p>

        {turns.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
            Fai una domanda sui regolamenti, per esempio: «Quante categorie di peso ci sono per i cadetti?»
          </p>
        )}

        {turns.map((turn, index) => (
          <div key={index} className="space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-[#0B1B3D] px-4 py-2 text-sm text-white">{turn.question}</p>
            {turn.reply ? <ReplyView reply={turn.reply} /> : <p className="text-sm text-slate-500" role="status">Cerco negli articoli e nei documenti…</p>}
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <form onSubmit={ask} className="sticky bottom-0 border-t border-slate-200 bg-white px-4 py-3">
        <div className="mx-auto flex w-full max-w-3xl items-end gap-2">
          <label className="sr-only" htmlFor="assistant-question">Domanda</label>
          <textarea
            id="assistant-question"
            value={question}
            onChange={event => setQuestion(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
            maxLength={500}
            rows={2}
            placeholder={transcribing ? 'Trascrizione in corso…' : 'Scrivi la tua domanda…'}
            disabled={transcribing}
            className="min-h-12 flex-1 resize-none rounded-lg border border-slate-300 p-2.5 text-sm"
          />
          <button
            type="button"
            onClick={recording ? stopRecording : startRecording}
            disabled={transcribing || busy}
            aria-label={recording ? 'Ferma la registrazione' : 'Detta la domanda'}
            aria-pressed={recording}
            className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border text-sm font-bold disabled:opacity-50 ${recording ? 'animate-pulse border-red-400 bg-red-600 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}
          >
            {recording ? <Square className="h-5 w-5" aria-hidden="true" /> : <Mic className="h-5 w-5" aria-hidden="true" />}
          </button>
          <button type="submit" disabled={busy || recording || question.trim().length < 3} aria-label="Invia la domanda" className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#0B1B3D] text-white disabled:opacity-50">
            <Send className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <p className="mx-auto mt-1 w-full max-w-3xl text-xs text-slate-500" role="status">
          {recording ? `Registrazione in corso (massimo ${MAX_SECONDS} secondi): premi il quadrato per terminare.`
            : micError || 'Con il microfono la domanda viene trascritta nella casella: rileggila prima di inviarla.'}
        </p>
      </form>
    </main>
  );
}

function ReplyView({ reply }: { reply: Reply }) {
  const style = reply.kind === 'answer' ? 'border-slate-200 bg-white'
    : reply.kind === 'error' ? 'border-red-200 bg-red-50 text-red-800'
      : 'border-amber-200 bg-amber-50';
  const citations = 'citations' in reply ? reply.citations : [];
  return (
    <div className={`max-w-[95%] space-y-3 rounded-2xl rounded-bl-sm border p-4 text-sm leading-relaxed ${style}`}>
      <p className="whitespace-pre-wrap">{reply.text}</p>
      {citations.length > 0 && (
        <div className="space-y-2 border-t border-slate-200 pt-3">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Fonti</p>
          <ol className="space-y-2">
            {citations.map(citation => (
              <li key={citation.n} className="text-xs">
                <a href={citation.url} target={citation.kind === 'article' ? undefined : '_blank'} rel="noopener" className="inline-flex items-start gap-1.5 font-semibold text-blue-700 underline">
                  {citation.kind === 'article'
                    ? <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    : <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  {citationLabel(citation)}
                </a>
                <details className="mt-1 text-slate-600">
                  <summary className="cursor-pointer">Mostra il passaggio</summary>
                  <p className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-2">{citation.excerpt}{citation.excerpt.length >= 500 ? '…' : ''}</p>
                </details>
              </li>
            ))}
          </ol>
        </div>
      )}
      {'remaining' in reply && typeof reply.remaining === 'number' && (
        <p className="text-xs text-slate-500">Domande rimaste oggi: {reply.remaining}.</p>
      )}
    </div>
  );
}
