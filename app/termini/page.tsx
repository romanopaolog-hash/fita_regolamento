import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, LegalSection } from '../legal-page';
import { getLegalContacts, LEGAL_VERSION, MINIMUM_AGE } from '../../lib/legal';

export const metadata: Metadata = { title: 'Termini d’uso · Portale Arbitrale' };

export default function TermsPage() {
  const { email } = getLegalContacts();
  const mail = <a className="underline" href={`mailto:${email}`}>{email}</a>;
  return (
    <LegalPage title="Termini e condizioni d’uso" updated={LEGAL_VERSION}>
      <p>Questi termini regolano l’uso del portale. Registrandoti, e accettando di nuovo ogni versione aggiornata, dichiari di averli letti e di accettarli. Versione e momento dell’accettazione restano registrati nel tuo account. Il trattamento dei dati personali è descritto nell’<Link className="underline" href="/privacy">informativa privacy</Link>.</p>

      <LegalSection title="1. Natura del portale">
        <p>Il portale è un’iniziativa non ufficiale, gratuita e senza scopo di lucro, che raccoglie e spiega regolamenti e materiali di Taekwondo per gli arbitri. Non è un servizio della Federazione Italiana Taekwondo (FITA) né di World Taekwondo (WT), non è affiliato a questi enti, non ne esprime posizioni ufficiali e non li impegna in alcun modo. Nomi e sigle degli enti sono citati solo per indicare i rispettivi regolamenti.</p>
      </LegalSection>

      <LegalSection title="2. Requisiti e account">
        <ul className="list-disc space-y-1 pl-5">
          <li>Per registrarti devi avere almeno {MINIMUM_AGE} anni e fornire dati veri e aggiornati.</li>
          <li>Ogni nuovo account viene approvato da un amministratore, che può rifiutarlo se non risulti un arbitro o un tecnico autorizzato.</li>
          <li>L’account è personale: non condividere le credenziali e avvisa subito il contatto indicato sotto se sospetti un accesso non autorizzato. Rispondi di quanto avviene con il tuo account per tua negligenza.</li>
          <li>Puoi cancellare l’account in qualsiasi momento dal profilo.</li>
        </ul>
      </LegalSection>

      <LegalSection title="3. Valore dei contenuti">
        <p>I contenuti hanno scopo solo informativo e formativo. Alcuni testi sono rielaborati, anche con strumenti di intelligenza artificiale, e revisionati da una persona, ma possono contenere errori, omissioni o non essere aggiornati.</p>
        <p><strong>Fanno fede esclusivamente i testi ufficiali pubblicati dagli enti competenti.</strong> Prima di qualsiasi decisione, in gara o fuori, verifica sempre il regolamento ufficiale in vigore. I contenuti del portale non sostituiscono le indicazioni ufficiali degli organi arbitrali.</p>
      </LegalSection>

      <LegalSection title="4. Assistente AI">
        <ul className="list-disc space-y-1 pl-5">
          <li>L’assistente è un sistema di intelligenza artificiale, come indicato accanto alla chat. Risponde solo con gli articoli del portale e i documenti ufficiali pubblicati nelle sezioni e cita la fonte, ma <strong>può sbagliare</strong>: le risposte sono un aiuto alla consultazione, non un’interpretazione ufficiale né un parere.</li>
          <li>Controlla sempre la fonte citata prima di usare una risposta.</li>
          <li>L’uso è soggetto a un limite giornaliero di domande e dettature, che può cambiare. Il servizio può non essere disponibile quando le quote dei fornitori sono esaurite.</li>
          <li>Non inserire nelle domande dati personali tuoi o di altre persone, né contenuti offensivi o illeciti.</li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Regole di comportamento">
        <ul className="list-disc space-y-1 pl-5">
          <li>Usa il portale solo per consultare regolamenti e materiali per l’attività arbitrale.</li>
          <li>Non inserire nelle segnalazioni o nelle domande dati di terzi, come nomi di atleti coinvolti in episodi di gara, né contenuti offensivi, discriminatori o illeciti.</li>
          <li>Non tentare di aggirare le regole o i limiti dell’assistente AI, di accedere ad aree o dati non autorizzati, di sovraccaricare il servizio o di estrarne i contenuti con programmi automatici.</li>
          <li>Non copiare, ripubblicare o ridistribuire in blocco i contenuti riservati agli utenti registrati.</li>
        </ul>
        <p>In caso di violazione l’account può essere sospeso o eliminato, anche senza preavviso nei casi gravi.</p>
      </LegalSection>

      <LegalSection title="6. Contenuti che invii">
        <p>Le segnalazioni e i suggerimenti che invii servono a correggere e migliorare i contenuti. Inviandoli ne autorizzi l’uso gratuito per questo scopo e garantisci che non violano diritti di altri. Ne resti responsabile.</p>
      </LegalSection>

      <LegalSection title="7. Amministratori">
        <p>Gli amministratori sono utenti a cui il titolare affida la gestione del portale. Si impegnano a usare i dati degli utenti solo per approvare e gestire gli account e le segnalazioni, a mantenerli riservati, a pubblicare documenti ufficiali solo dopo averli controllati e a non importare documenti con dati personali non necessari.</p>
      </LegalSection>

      <LegalSection title="8. Proprietà intellettuale">
        <p>I regolamenti e i documenti ufficiali appartengono ai rispettivi titolari. I documenti di World Taekwondo sono riprodotti con l’autorizzazione dell’ente; gli altri provengono da fonti pubbliche ufficiali, citate e collegate dove possibile. Chi ritiene che un contenuto violi propri diritti può scrivere a {mail}: il contenuto viene verificato e, se necessario, rimosso al più presto.</p>
        <p>Testi, struttura e grafica originali del portale non possono essere riprodotti fuori dal portale senza autorizzazione.</p>
      </LegalSection>

      <LegalSection title="9. Disponibilità e limitazione di responsabilità">
        <p>Il portale è offerto gratuitamente, così com’è, senza garanzia di disponibilità continua, di assenza di errori o di aggiornamento dei contenuti. Può essere modificato, sospeso o chiuso in qualsiasi momento.</p>
        <p>Nei limiti consentiti dalla legge, il titolare e gli amministratori non rispondono di danni derivanti dall’uso dei contenuti o delle risposte dell’assistente AI, né di decisioni prese sulla loro base, né di interruzioni del servizio. Restano ferme la responsabilità per dolo o colpa grave (art. 1229 del Codice civile) e i diritti che la legge riconosce al consumatore.</p>
      </LegalSection>

      <LegalSection title="10. Modifiche dei termini">
        <p>Questi termini possono cambiare. La nuova versione è pubblicata su questa pagina con la data di aggiornamento e al primo accesso successivo ti chiediamo di accettarla. Se non la accetti, puoi cancellare l’account dal profilo.</p>
      </LegalSection>

      <LegalSection title="11. Legge applicabile e contatti">
        <p>I termini sono regolati dalla legge italiana. Se sei un consumatore, per qualsiasi controversia è competente il giudice del luogo della tua residenza o del tuo domicilio (art. 66-bis del Codice del consumo).</p>
        <p>Per domande, segnalazioni o richieste di rimozione: {mail}.</p>
      </LegalSection>
    </LegalPage>
  );
}
