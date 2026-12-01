import type { Metadata } from 'next';
import { LegalPage, LegalSection } from '../legal-page';
import { getLegalContacts, LEGAL_VERSION, MINIMUM_AGE } from '../../lib/legal';

export const metadata: Metadata = { title: 'Informativa privacy · FITA Regolamento' };

export default function PrivacyPage() {
  const { controller, email } = getLegalContacts();
  return (
    <LegalPage title="Informativa sul trattamento dei dati personali" updated={LEGAL_VERSION}>
      <p>Questa informativa spiega quali dati personali tratta il portale, perché, con quali fornitori e quali diritti hai, ai sensi degli articoli 13 e 14 del Regolamento (UE) 2016/679 (GDPR).</p>

      <LegalSection title="1. Titolare del trattamento">
        <p>Titolare: {controller}. Contatto per qualsiasi richiesta sulla privacy: <a className="underline" href={`mailto:${email}`}>{email}</a>.</p>
        <p>Il portale è un’iniziativa non ufficiale e non è un servizio della Federazione Italiana Taekwondo né di World Taekwondo.</p>
      </LegalSection>

      <LegalSection title="2. Dati trattati">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Account:</strong> nome, cognome, indirizzo email, password (gestita dal fornitore di autenticazione, mai visibile agli amministratori), regione di appartenenza.</li>
          <li><strong>Gestione dell’accesso:</strong> ruolo (utente o amministratore), stato di approvazione dell’account, preferenza sulle notifiche.</li>
          <li><strong>Notifiche push:</strong> se le attivi, l’indirizzo tecnico del dispositivo fornito dal browser e le relative chiavi, collegati al tuo account.</li>
          <li><strong>Assistente AI:</strong> le domande che scrivi o detti all’assistente e l’audio della dettatura. Sono inviati al fornitore AI solo per generare la risposta o la trascrizione; i fornitori non li conservano. L’audio non viene salvato. Il portale conserva <strong>in forma anonima</strong> il testo delle domande e delle risposte, con le fonti citate e il solo giorno, senza alcun collegamento al tuo account; conserva inoltre il numero di domande e dettature di ogni utente per giorno (per il limite giornaliero) e statistiche anonime sull’uso.</li>
          <li><strong>Segnalazioni:</strong> il testo che invii per segnalare errori o suggerimenti sugli articoli, con il tuo nome.</li>
          <li><strong>Dati tecnici:</strong> registri di accesso e di errore generati dai server, conservati dal fornitore di hosting per il tempo necessario alla sicurezza e al funzionamento.</li>
        </ul>
      </LegalSection>

      <LegalSection title="3. Finalità e basi giuridiche">
        <ul className="list-disc space-y-1 pl-5">
          <li>Creare e gestire l’account e dare accesso ai contenuti riservati: esecuzione del servizio richiesto (art. 6.1.b GDPR).</li>
          <li>Inviare notifiche push sulle novità: consenso (art. 6.1.a), revocabile in ogni momento dal profilo.</li>
          <li>Gestire le segnalazioni sugli articoli: esecuzione del servizio richiesto (art. 6.1.b).</li>
          <li>Rispondere alle domande all’assistente AI e trascrivere la dettatura: esecuzione del servizio richiesto (art. 6.1.b). L’uso dell’assistente è facoltativo.</li>
          <li>Consultare in forma anonima domande e risposte dell’assistente per capire quali regole non sono chiare o quali documenti mancano: legittimo interesse a migliorare il servizio (art. 6.1.f). Le voci non sono collegate a chi le ha scritte; se una domanda contenesse comunque dati personali, gli amministratori la eliminano.</li>
          <li>Proteggere il portale da abusi e accessi non autorizzati: legittimo interesse (art. 6.1.f).</li>
        </ul>
      </LegalSection>

      <LegalSection title="4. Fornitori e trasferimenti fuori dall’Unione europea">
        <p>Sito, database e file sono su server nell’Unione europea (Francoforte, Germania). I dati sono trattati per conto del titolare dai seguenti fornitori:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Render Services Inc.</strong>: hosting del sito, su server a Francoforte.</li>
          <li><strong>Supabase Inc.</strong>: database e archivio file (account e password cifrate, contenuti, segnalazioni, iscrizioni alle notifiche), su server a Francoforte.</li>
          <li><strong>Cloudflare Inc.</strong>: assistente AI (risposte, ricerca per significato e trascrizione della dettatura) con il servizio Workers AI, su server della propria rete globale. Cloudflare non conserva domande, risposte e audio dopo l’elaborazione e non li usa per addestrare modelli.</li>
          <li><strong>Groq Inc.</strong>: riserva dell’assistente AI quando la quota giornaliera di Cloudflare è esaurita, su server negli Stati Uniti, con la conservazione dei dati disattivata (Zero Data Retention) e senza uso per l’addestramento.</li>
          <li><strong>Servizi push del browser</strong> (per esempio Google, Apple o Mozilla): ricevono le notifiche cifrate da recapitare al dispositivo.</li>
        </ul>
        <p>Render, Supabase, Cloudflare e Groq sono società con sede negli Stati Uniti. I trasferimenti verso gli Stati Uniti avvengono sulla base della decisione di adeguatezza della Commissione europea per le organizzazioni aderenti al Data Privacy Framework o di clausole contrattuali standard (artt. 45 e 46 GDPR), previste negli accordi sul trattamento dei dati dei fornitori.</p>
        <p>Alcuni articoli includono video di YouTube (in modalità senza cookie) o di Instagram: quando li apri, il tuo browser si collega direttamente a quei servizi, che trattano i dati secondo le proprie informative.</p>
      </LegalSection>

      <LegalSection title="5. Conservazione">
        <ul className="list-disc space-y-1 pl-5">
          <li>Dati dell’account e preferenze: finché l’account esiste. Alla cancellazione vengono eliminati anche iscrizioni push e segnalazioni collegate.</li>
          <li>Iscrizioni push: fino alla disattivazione delle notifiche o alla cancellazione dell’account.</li>
          <li>Versioni precedenti dei contenuti del portale: 90 giorni.</li>
          <li>Audio della dettatura: non conservato. Domande e risposte dell’assistente, in forma anonima: 180 giorni, poi cancellate automaticamente. Contatori giornalieri per utente: finché l’account esiste. Statistiche sull’uso dell’AI: senza riferimento all’utente.</li>
        </ul>
      </LegalSection>

      <LegalSection title="6. Cookie e memoria del dispositivo">
        <p>Il portale usa solo cookie tecnici necessari all’accesso, impostati dal sistema di accesso, e la memoria locale del browser per preferenze come tema, dimensione del testo, preferiti e una copia dei contenuti per caricarli più in fretta. Non usa cookie di profilazione né strumenti di analisi.</p>
      </LegalSection>

      <LegalSection title="7. I tuoi diritti">
        <p>Puoi chiedere accesso, rettifica, cancellazione, limitazione, portabilità dei dati e opporti al trattamento basato sul legittimo interesse (artt. 15-22 GDPR), scrivendo al contatto indicato sopra. Puoi revocare il consenso alle notifiche dal profilo e cancellare l’account in autonomia.</p>
        <p>Hai inoltre il diritto di proporre reclamo al <a className="underline" href="https://www.garanteprivacy.it" target="_blank" rel="noopener noreferrer">Garante per la protezione dei dati personali</a>.</p>
      </LegalSection>

      <LegalSection title="8. Età minima">
        <p>Il portale è riservato agli arbitri: per registrarti devi avere almeno {MINIMUM_AGE} anni.</p>
      </LegalSection>

      <LegalSection title="9. Assistente basato sull’intelligenza artificiale">
        <p>L’assistente è un sistema di intelligenza artificiale (art. 50 del Regolamento UE 2024/1689, AI Act): lo indica sempre accanto alla chat. Risponde solo con i testi dei documenti ufficiali caricati nel portale, cita documento e pagina, e se non trova la risposta lo dice. Non prende decisioni che ti riguardano e non crea profili. Le risposte possono contenere errori: fa fede il testo ufficiale. Non inserire dati personali tuoi o di altre persone nelle domande.</p>
      </LegalSection>
    </LegalPage>
  );
}
