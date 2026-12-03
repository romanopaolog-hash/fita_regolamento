// Promemoria delle convenzioni di scrittura di articoli e notizie, sotto l'editor.
// Deve restare allineato a renderRichContent / renderFormattedText in app/page.tsx.

const ROWS: Array<{ write: string; result: React.ReactNode; note?: string }> = [
  { write: '**testo**', result: <strong>testo</strong>, note: 'oppure seleziona e premi B' },
  { write: '*testo*', result: <em>testo</em>, note: 'oppure I' },
  { write: '<u>testo</u>', result: <u>testo</u>, note: 'oppure U' },
  { write: '# Titolo', result: <span className="text-base font-bold">Titolo</span>, note: '## e ### per titoli più piccoli' },
  { write: '• punto', result: <span>• punto</span>, note: 'a inizio riga: vanno bene anche - * ◦ ▪ ● ► ✓ e simili' },
  { write: '1. punto', result: <span>1. punto</span>, note: 'elenco numerato; anche 1)' },
  { write: 'a) punto', result: <span>a) punto</span>, note: 'elenco con lettere; anche a. oppure A)' },
  { write: '  • sottopunto', result: <span className="pl-4">◦ sottopunto</span>, note: 'premi Tab sul punto (Maiusc+Tab per tornare indietro), oppure due spazi prima del simbolo' },
  { write: '---', result: <span className="block h-px w-16 bg-slate-300" />, note: 'da solo su una riga: separatore' },
  { write: '[testo](https://…)', result: <span className="text-blue-700 underline">testo</span>, note: 'link a un sito; il pulsante Link collega anche un articolo' },
  { write: 'https://…', result: <span className="text-blue-700 underline">https://…</span>, note: 'gli indirizzi diventano link da soli' },
];

export default function FormattingGuide({ lists = true }: { lists?: boolean }) {
  return (
    <details className="group mt-1.5 rounded-lg border border-slate-200 bg-white text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2.5 py-1.5 font-semibold text-slate-600 hover:text-[#0B1B3D] [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">›</span> Come formattare il testo
      </summary>
      <div className="border-t border-slate-200 px-2.5 py-2">
        <table className="w-full border-separate border-spacing-y-1">
          <thead className="sr-only"><tr><th>Scrivi</th><th>Risultato</th><th>Nota</th></tr></thead>
          <tbody>
            {ROWS.map(row => (
              <tr key={row.write} className="align-middle">
                <td className="w-[38%] pr-2"><code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">{row.write}</code></td>
                <td className="w-[28%] pr-2 text-slate-800">{row.result}</td>
                <td className="text-slate-500">{row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {lists && <p className="mt-1.5 text-slate-500">Negli elenchi: Invio continua l’elenco, Invio su un punto vuoto lo chiude, Shift+Invio va a capo senza nuovo punto.</p>}
      </div>
    </details>
  );
}
