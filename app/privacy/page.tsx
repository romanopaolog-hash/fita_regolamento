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
          <li><strong>Segnalazioni:</strong> il testo che invii per segnalare errori o suggerimenti sugli articoli, con il tuo nome.</li>
          <li><strong>Dati tecnici:</strong> registri di accesso e di errore generati dai server, conservati dal fornitore di hosting per il tempo necessario alla sicurezza e al funzionamento.</li>
        </ul>
      </LegalSection>

      <LegalSection title="3. Finalità e basi giuridiche">
        <ul className="list-disc space-y-1 pl-5">
          <li>Creare e gestire l’account e dare accesso ai contenuti riservati: esecuzione del servizio richiesto (art. 6.1.b GDPR).</li>
          <li>Inviare notifiche push sulle novità: consenso (art. 6.1.a), revocabile in ogni momento dal profilo.</li>
          <li>Gestire le segnalazioni sugli articoli: esecuzione del servizio richiesto (art. 6.1.b).</li>
          <li>Proteggere il portale da abusi e accessi non autorizzati: legittimo interesse (art. 6.1.f).</li>
        </ul>
      </LegalSection>

      <LegalSection title="4. Fornitori e trasferimenti fuori dall’Unione europea">
        <p>Sito, database e file sono su server nell’Unione europea (Francoforte, Germania). I dati sono trattati per conto del titolare dai seguenti fornitori:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Render Services Inc.</strong>: hosting del sito, su server a Francoforte.</li>
          <li><strong>Supabase Inc.</strong>: database e archivio file (contenuti, segnalazioni, iscrizioni alle notifiche), su server a Francoforte.</li>
          <li><strong>Clerk Inc.</strong> (Stati Uniti): gestione degli account e dell’accesso. Clerk aderisce all’EU-U.S. Data Privacy Framework.</li>
          <li><strong>Servizi push del browser</strong> (per esempio Google, Apple o Mozilla): ricevono le notifiche cifrate da recapitare al dispositivo.</li>
        </ul>
        <p>Render, Supabase e Clerk sono società con sede negli Stati Uniti. Eventuali trasferimenti verso gli Stati Uniti avvengono sulla base della decisione di adeguatezza della Commissione europea per le organizzazioni aderenti al Data Privacy Framework o di clausole contrattuali standard (artt. 45 e 46 GDPR).</p>
        <p>Alcuni articoli includono video di YouTube (in modalità senza cookie) o di Instagram: quando li apri, il tuo browser si collega direttamente a quei servizi, che trattano i dati secondo le proprie informative.</p>
      </LegalSection>

      <LegalSection title="5. Conservazione">
        <ul className="list-disc space-y-1 pl-5">
          <li>Dati dell’account e preferenze: finché l’account esiste. Alla cancellazione vengono eliminati anche iscrizioni push e segnalazioni collegate.</li>
          <li>Iscrizioni push: fino alla disattivazione delle notifiche o alla cancellazione dell’account.</li>
          <li>Versioni precedenti dei contenuti del portale: 90 giorni.</li>
        </ul>
      </LegalSection>

      <LegalSection title="6. Cookie e memoria del dispositivo">
        <p>Il portale usa solo cookie tecnici necessari all’accesso, impostati dal fornitore di autenticazione, e la memoria locale del browser per preferenze come tema, dimensione del testo, preferiti e una copia dei contenuti per caricarli più in fretta. Non usa cookie di profilazione né strumenti di analisi.</p>
      </LegalSection>

      <LegalSection title="7. I tuoi diritti">
        <p>Puoi chiedere accesso, rettifica, cancellazione, limitazione, portabilità dei dati e opporti al trattamento basato sul legittimo interesse (artt. 15-22 GDPR), scrivendo al contatto indicato sopra. Puoi revocare il consenso alle notifiche dal profilo e cancellare l’account in autonomia.</p>
        <p>Hai inoltre il diritto di proporre reclamo al <a className="underline" href="https://www.garanteprivacy.it" target="_blank" rel="noopener noreferrer">Garante per la protezione dei dati personali</a>.</p>
      </LegalSection>

      <LegalSection title="8. Età minima">
        <p>Per registrarti devi avere almeno {MINIMUM_AGE} anni (art. 2-quinquies del Codice privacy).</p>
      </LegalSection>
    </LegalPage>
  );
}
