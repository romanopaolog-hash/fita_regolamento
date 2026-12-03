'use client';

import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import Link from 'next/link';
import AnswerText from './answer-text';
import { BookOpen, Bot, FileText, Mic, Send, Square, X } from 'lucide-react';

// Assistente AI dentro il portale (pannello laterale su computer, foglio dal basso su telefono).
// Risponde solo con articoli e documenti pubblicati, con citazioni verificate.
// La conversazione resta finché la pagina è aperta: non viene salvata.

type Citation = { n: number; kind?: 'article' | 'document'; title: string; url: string; excerpt: string; section?: string; versionLabel?: string; page?: number };

/** Etichetta della fonte: articolo del portale (sezione) o documento ufficiale (versione e pagina). */
const citationLabel = (c: Citation) => c.kind === 'article'
  ? `${c.title} (articolo, sezione ${c.section})`
  : `${c.title} (${c.versionLabel}), pagina ${c.page}`;
type Reply =
  | { kind: 'answer'; text: string; citations: Citation[]; provider: string; remaining?: number }
  | { kind: 'not_found'; text: string; remaining?: number }
  | { kind: 'search'; text: string; citations: Citation[]; remaining?: number }
  | { kind: 'error'; text: string };
type Turn = { question: string; reply: Reply | null };

const MAX_SECONDS = 60;
/** Trascinando il foglio verso il basso oltre questa distanza (px) si chiude. */
const DRAG_CLOSE = 110;

function preferredAudioType() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

/** Id dell'articolo da un link /?articolo=… */
const articleIdOf = (url: string) => {
  try { return new URL(url, 'http://x').searchParams.get('articolo'); } catch { return null; }
};

export default function AssistantPanel({ open, onClose, onOpenArticle, onDrag }: {
  open: boolean;
  onClose: () => void;
  onOpenArticle: (articleId: string) => void;
  /** Spostamento verticale del foglio durante il trascinamento (solo telefono); null a fine gesto. */
  onDrag: (offset: number | null) => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState('');
  // Documenti ufficiali: l'admin li permette (per tutti); ogni utente può escluderli dalla propria chat.
  const [documentsAllowed, setDocumentsAllowed] = useState(false);
  // Di default solo gli articoli. L'interruttore vale finché l'app o la pagina resta aperta:
  // a ogni nuovo avvio riparte spento (la scelta non viene ricordata).
  const [includeDocuments, setIncludeDocuments] = useState(false);
  useEffect(() => {
    // Toglie la preferenza salvata dalle versioni precedenti, che la ricordavano.
    try { window.localStorage.removeItem('fita_ai_documents'); } catch {}
  }, []);
  useEffect(() => {
    if (!open) return;
    void fetch('/api/chat', { cache: 'no-store', credentials: 'same-origin' })
      .then(response => response.ok ? response.json() : null)
      .then((result: { documentsEnabled?: boolean } | null) => setDocumentsAllowed(result?.documentsEnabled !== false))
      .catch(() => {});
  }, [open]);
  const toggleDocuments = () => setIncludeDocuments(value => !value);
  const recorder = useRef<MediaRecorder | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bottom = useRef<HTMLDivElement | null>(null);
  const input = useRef<HTMLTextAreaElement | null>(null);
  // Trascinamento del foglio (telefono): inizio, ultimo punto e se il gesto è partito davvero.
  const drag = useRef<{ startY: number; lastY: number; lastT: number; velocity: number; active: boolean; pointerId: number } | null>(null);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [turns]);
  // La casella parte alta quanto i pulsanti (48 px) e cresce con il testo fino a 128 px.
  useEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = '48px';
    box.style.height = `${Math.min(128, Math.max(48, box.scrollHeight))}px`;
  }, [question]);
  useEffect(() => {
    if (!open) return;
    // Su telefono non si apre la tastiera da sola: copre metà del foglio.
    if (window.matchMedia('(min-width: 768px)').matches) setTimeout(() => input.current?.focus(), 320);
  }, [open]);

  const ask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = question.trim();
    if (text.length < 3 || busy) return;
    setBusy(true);
    setQuestion('');
    setTurns(current => [...current, { question: text, reply: null }]);
    const response = await fetch('/api/chat', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: text, includeDocuments: documentsAllowed && includeDocuments }),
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

  // Su telefono il foglio si chiude trascinandolo in basso dalla maniglia o dall'intestazione:
  // oltre DRAG_CLOSE px, o con un colpo veloce, si chiude; altrimenti torna su con un'animazione.
  const isPhone = () => !window.matchMedia('(min-width: 768px)').matches;
  const dragHandlers = {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!isPhone() || (event.pointerType === 'mouse' && event.button !== 0)) return;
      drag.current = { startY: event.clientY, lastY: event.clientY, lastT: event.timeStamp, velocity: 0, active: false, pointerId: event.pointerId };
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      const state = drag.current;
      if (!state) return;
      const offset = event.clientY - state.startY;
      // Il gesto parte solo dopo qualche pixel verso il basso: così i tocchi sui pulsanti restano clic.
      if (!state.active) {
        if (offset < 8) return;
        state.active = true;
        try { event.currentTarget.setPointerCapture(state.pointerId); } catch { /* funziona anche senza */ }
      }
      const dt = Math.max(1, event.timeStamp - state.lastT);
      state.velocity = (event.clientY - state.lastY) / dt;
      state.lastY = event.clientY;
      state.lastT = event.timeStamp;
      onDrag(Math.max(0, offset));
    },
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => {
      const state = drag.current;
      drag.current = null;
      if (!state?.active) return;
      const offset = event.clientY - state.startY;
      onDrag(null);
      if (offset > DRAG_CLOSE || state.velocity > 0.6) onClose();
    },
    onPointerCancel: () => { if (drag.current?.active) onDrag(null); drag.current = null; },
  };

  return (
    <div className="flex h-full min-h-0 flex-col text-slate-800">
      <div {...dragHandlers} className="shrink-0 touch-none md:touch-auto">
      <div className="flex justify-center bg-white pt-2 pb-1 md:hidden" aria-hidden="true">
        <span className="h-1.5 w-10 rounded-full bg-slate-300" />
      </div>
      <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5 md:py-3">
        <Bot className="h-5 w-5 shrink-0 text-[#A60F2D]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-[#0B1B3D]">Assistente AI</h2>
          <p className="text-xs text-slate-500">Risponde solo dagli articoli e dai documenti del portale</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Chiudi l’assistente" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>
      </div>

      {documentsAllowed && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2">
          <span className="text-xs text-slate-600">
            {includeDocuments ? 'Cerco negli articoli e nei documenti ufficiali' : 'Cerco solo negli articoli del portale'}
          </span>
          <button type="button" role="switch" aria-checked={includeDocuments} onClick={toggleDocuments}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 text-xs font-semibold text-[#0B1B3D] hover:bg-slate-100">
            Documenti
            <span aria-hidden="true" className={`relative h-4 w-7 rounded-full transition-colors duration-200 ${includeDocuments ? 'bg-[#0B1B3D]' : 'bg-slate-300'}`}>
              <span className={`absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform duration-200 motion-reduce:transition-none ${includeDocuments ? 'translate-x-3' : 'translate-x-0'}`} />
            </span>
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
        <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
          <strong>Stai parlando con un sistema di intelligenza artificiale.</strong> Risponde solo con gli articoli del portale e i documenti ufficiali pubblicati nelle sezioni, e cita sempre la fonte.
          Le risposte possono contenere errori: <strong>fa fede il testo ufficiale</strong>. Non inserire dati personali.
          Domande e audio sono elaborati da Cloudflare (e, se serve, da Groq). L’audio non viene conservato; domande e risposte sono conservate <strong>in forma anonima</strong> per 180 giorni, per migliorare i contenuti del portale.{' '}
          <Link href="/privacy" className="font-semibold underline">Informativa</Link>.
        </p>

        {turns.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
            Fai una domanda sui regolamenti, per esempio: «Come avviene il sorteggio delle forme?»
          </p>
        )}

        {turns.map((turn, index) => (
          <div key={index} className="space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-[#0B1B3D] px-4 py-2 text-sm text-white">{turn.question}</p>
            {turn.reply
              ? <ReplyView reply={turn.reply} turnIndex={index} onOpenArticle={onOpenArticle} />
              : <p className="text-sm text-slate-500" role="status">Cerco negli articoli e nei documenti…</p>}
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <form onSubmit={ask} className="shrink-0 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-end gap-2">
          <label className="sr-only" htmlFor="assistant-question">Domanda</label>
          <textarea
            ref={input}
            id="assistant-question"
            value={question}
            onChange={event => setQuestion(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
            maxLength={500}
            rows={1}
            placeholder={transcribing ? 'Trascrizione in corso…' : 'Scrivi la tua domanda…'}
            disabled={transcribing}
            className="block h-12 max-h-32 min-w-0 flex-1 resize-none rounded-lg border border-slate-300 px-3 py-[11px] text-base leading-6 sm:text-sm sm:leading-6"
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
        <p className="mt-1 text-xs text-slate-500" role="status">
          {recording ? `Registrazione in corso (massimo ${MAX_SECONDS} secondi): premi il quadrato per terminare.`
            : micError || 'Con il microfono la domanda viene trascritta nella casella: rileggila prima di inviarla.'}
        </p>
      </form>
    </div>
  );
}

function ReplyView({ reply, turnIndex, onOpenArticle }: { reply: Reply; turnIndex: number; onOpenArticle: (id: string) => void }) {
  const style = reply.kind === 'answer' ? 'border-slate-200 bg-white'
    : reply.kind === 'error' ? 'border-red-200 bg-red-50 text-red-800'
      : 'border-amber-200 bg-amber-50';
  const citations = 'citations' in reply ? reply.citations : [];
  const anchor = (n: number) => `fonte-${turnIndex}-${n}`;
  return (
    <div className={`space-y-4 rounded-2xl rounded-bl-sm border px-4 py-3.5 text-sm leading-relaxed ${style}`}>
      {reply.kind === 'answer'
        ? <AnswerText text={reply.text} sources={citations.length ? Math.max(...citations.map(c => c.n)) : 0} anchor={anchor} />
        : <p className="whitespace-pre-wrap">{reply.text}</p>}
      {citations.length > 0 && (
        <div className="space-y-2 border-t border-slate-200 pt-3">
          <p className="text-xs font-semibold text-slate-500">Fonti</p>
          <ol className="space-y-2">
            {citations.map(citation => {
              const articleId = citation.kind === 'article' ? articleIdOf(citation.url) : null;
              const label = (
                <>
                  <span className="mt-px inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded bg-slate-100 px-1 text-[11px] font-semibold text-[#0B1B3D]">{citation.n}</span>
                  {articleId ? <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  <span className="underline decoration-slate-300 underline-offset-2 group-hover:decoration-[#0B1B3D]">{citationLabel(citation)}</span>
                </>
              );
              return (
                <li key={citation.n} id={anchor(citation.n)} className="scroll-mt-4 text-[13px]">
                  {articleId
                    ? <button type="button" onClick={() => onOpenArticle(articleId)} className="group inline-flex items-start gap-1.5 text-left font-medium text-[#0B1B3D]">{label}</button>
                    : <a href={citation.url} target="_blank" rel="noopener" className="group inline-flex items-start gap-1.5 font-medium text-[#0B1B3D]">{label}</a>}
                  <details className="mt-1 pl-6 text-slate-600">
                    <summary className="cursor-pointer text-xs">Mostra il passaggio</summary>
                    <p className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs">{citation.excerpt}{citation.excerpt.length >= 500 ? '…' : ''}</p>
                  </details>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {'remaining' in reply && typeof reply.remaining === 'number' && (
        <p className="text-xs text-slate-500">Domande rimaste oggi: {reply.remaining}.</p>
      )}
    </div>
  );
}
