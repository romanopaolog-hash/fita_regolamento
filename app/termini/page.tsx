import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, LegalSection } from '../legal-page';
import { getLegalContacts, LEGAL_VERSION, MINIMUM_AGE } from '../../lib/legal';

export const metadata: Metadata = { title: 'Termini d’uso · FITA Regolamento' };

export default function TermsPage() {
  const { email } = getLegalContacts();
  return (
    <LegalPage title="Termini e condizioni d’uso" updated={LEGAL_VERSION}>
      <p>Registrandoti e usando il portale accetti questi termini. Il trattamento dei dati personali è descritto nell’<Link className="underline" href="/privacy">informativa privacy</Link>.</p>

      <LegalSection title="1. Natura del portale">
        <p>Il portale è un’iniziativa non ufficiale che raccoglie e spiega regolamenti e materiali di Taekwondo. Non è un servizio della Federazione Italiana Taekwondo né di World Taekwondo e non ne esprime posizioni ufficiali.</p>
      </LegalSection>

      <LegalSection title="2. Valore dei contenuti">
        <p>I contenuti hanno scopo informativo e formativo. Alcuni testi sono rielaborati, anche con strumenti di intelligenza artificiale, e revisionati da una persona, ma possono contenere errori o non essere aggiornati.</p>
        <p>L’assistente AI risponde solo sulla base dei documenti ufficiali caricati nel portale e indica sempre la fonte, ma può sbagliare: le sue risposte sono un aiuto alla consultazione, non un’interpretazione ufficiale.</p>
        <p>Fanno fede esclusivamente i testi ufficiali pubblicati dagli enti competenti. Prima di qualsiasi decisione, in gara o fuori, verifica sempre il regolamento ufficiale in vigore. Il portale non risponde di decisioni prese sulla base dei suoi contenuti.</p>
      </LegalSection>

      <LegalSection title="3. Account">
        <ul className="list-disc space-y-1 pl-5">
          <li>Per registrarti devi avere almeno {MINIMUM_AGE} anni e fornire dati veritieri.</li>
          <li>Gli account nuovi vengono approvati da un amministratore, che può rifiutarli o sospenderli in caso di violazione di questi termini.</li>
          <li>Le credenziali sono personali: non condividerle e avvisa subito il contatto indicato sotto se sospetti un accesso non autorizzato.</li>
          <li>Puoi cancellare il tuo account in qualsiasi momento dal profilo.</li>
        </ul>
      </LegalSection>

      <LegalSection title="4. Regole di comportamento">
        <ul className="list-disc space-y-1 pl-5">
          <li>Non inserire nelle segnalazioni o nelle domande all’assistente AI dati personali di altre persone, come nomi di atleti coinvolti in episodi di gara.</li>
          <li>Non usare l’assistente AI per scopi diversi dalla consultazione dei regolamenti, né tentare di aggirarne le regole o i limiti giornalieri.</li>
          <li>Non tentare di accedere ad aree o dati non autorizzati, né di sovraccaricare il servizio.</li>
          <li>Non copiare o ridistribuire in blocco i contenuti riservati agli utenti registrati.</li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Diritti sui contenuti">
        <p>I regolamenti appartengono ai rispettivi titolari. Il portale rimanda ai documenti originali dove possibile. Chi ritiene che un contenuto violi propri diritti può scrivere al contatto indicato sotto per chiederne la rimozione.</p>
      </LegalSection>

      <LegalSection title="6. Disponibilità del servizio">
        <p>Il portale è offerto gratuitamente e senza garanzia di disponibilità continua. Può essere modificato, sospeso o interrotto in qualsiasi momento.</p>
      </LegalSection>

      <LegalSection title="7. Modifiche e contatti">
        <p>Questi termini possono cambiare: la nuova versione sarà pubblicata su questa pagina con la data di aggiornamento. Per domande o segnalazioni: <a className="underline" href={`mailto:${email}`}>{email}</a>.</p>
        <p>I termini sono regolati dalla legge italiana.</p>
      </LegalSection>
    </LegalPage>
  );
}
