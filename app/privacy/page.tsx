import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, LegalSection } from '../legal-page';
import { getLegalContacts, LEGAL_VERSION, MINIMUM_AGE } from '../../lib/legal';

export const metadata: Metadata = { title: 'Informativa privacy · Portale Arbitrale' };

export default function PrivacyPage() {
  const { controller, email } = getLegalContacts();
  const mail = <a className="underline" href={`mailto:${email}`}>{email}</a>;
  return (
    <LegalPage title="Informativa sul trattamento dei dati personali" updated={LEGAL_VERSION}>
      <p>Questa informativa spiega quali dati personali tratta il portale, perché, per quanto tempo, con quali fornitori e quali diritti hai, ai sensi degli articoli 13 e 14 del Regolamento (UE) 2016/679 (GDPR) e del Codice in materia di protezione dei dati personali (D.lgs. 196/2003, come modificato dal D.lgs. 101/2018).</p>

      <LegalSection title="1. Titolare del trattamento e contatti">
        <p>Titolare: {controller}. Per qualsiasi richiesta sulla privacy, compreso l’esercizio dei tuoi diritti: {mail}.</p>
        <p>Il portale è un’iniziativa non ufficiale, gratuita e senza scopo di lucro. Non è un servizio della Federazione Italiana Taekwondo (FITA) né di World Taekwondo (WT) e non è affiliato a questi enti.</p>
      </LegalSection>

      <LegalSection title="2. Quali dati trattiamo">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Account:</strong> nome, cognome, indirizzo email, regione di appartenenza, data di creazione e la password, conservata solo in forma cifrata dal fornitore di autenticazione e mai visibile agli amministratori.</li>
          <li><strong>Accesso con Google (facoltativo):</strong> se scegli “Accedi con Google”, Google ci comunica nome, cognome e indirizzo email del tuo account Google. Non riceviamo la tua password Google.</li>
          <li><strong>Gestione dell’accesso:</strong> ruolo (utente o amministratore), stato di approvazione o blocco dell’account, versione e data di accettazione di questa informativa e dei termini, preferenza sulle notifiche.</li>
          <li><strong>Notifiche push (facoltative):</strong> se le attivi, l’indirizzo tecnico del dispositivo fornito dal browser e le relative chiavi, collegati al tuo account.</li>
          <li><strong>Assistente AI (facoltativo):</strong> le domande che scrivi o detti e l’audio della dettatura, inviati al fornitore AI solo per generare la risposta o la trascrizione. L’audio non viene salvato. Il portale conserva <strong>in forma anonima</strong> il testo di domande e risposte con le fonti citate e il solo giorno, senza alcun collegamento al tuo account, e conserva per pochi giorni il numero di domande e dettature fatte da ciascun utente (per il limite giornaliero).</li>
          <li><strong>Segnalazioni sugli articoli:</strong> il testo che invii per segnalare errori o suggerimenti, con il tuo nome.</li>
          <li><strong>Dati tecnici:</strong> registri di accesso e di errore generati automaticamente dai server (per esempio indirizzo IP, data e ora, pagina richiesta), conservati dal fornitore di hosting per sicurezza e funzionamento.</li>
          <li><strong>Documenti ufficiali:</strong> regolamenti e comunicati pubblicati dagli enti del Taekwondo, raccolti dagli amministratori (vedi punto 13). Possono contenere nomi di dirigenti, ufficiali di gara o altre persone citate dagli enti stessi.</li>
        </ul>
        <p>Non trattiamo categorie particolari di dati (art. 9 GDPR) né dati giudiziari: non inserirli nelle domande o nelle segnalazioni.</p>
      </LegalSection>

      <LegalSection title="3. Perché li trattiamo (finalità e basi giuridiche)">
        <ul className="list-disc space-y-1 pl-5">
          <li>Creare e gestire l’account, verificare che tu sia un arbitro autorizzato e darti accesso ai contenuti riservati: esecuzione del servizio che richiedi (art. 6.1.b GDPR).</li>
          <li>Rispondere alle domande all’assistente AI e trascrivere la dettatura: esecuzione del servizio richiesto (art. 6.1.b). L’uso dell’assistente è facoltativo.</li>
          <li>Gestire le segnalazioni sugli articoli: esecuzione del servizio richiesto (art. 6.1.b).</li>
          <li>Inviare notifiche push sulle novità: consenso (art. 6.1.a), revocabile in ogni momento dal profilo senza conseguenze.</li>
          <li>Consultare in forma anonima domande e risposte dell’assistente per capire quali regole non sono chiare o quali documenti mancano, e applicare un limite giornaliero di domande: legittimo interesse a migliorare il servizio e a contenerne i costi (art. 6.1.f).</li>
          <li>Proteggere il portale da abusi, accessi non autorizzati e attacchi informatici: legittimo interesse (art. 6.1.f).</li>
          <li>Conservare la prova della tua accettazione di informativa e termini: legittimo interesse a dimostrare il corretto funzionamento del servizio (art. 6.1.f).</li>
          <li>Pubblicare documenti ufficiali già resi pubblici dagli enti, per consultarli e farli usare all’assistente: legittimo interesse alla diffusione delle regole sportive tra gli arbitri (art. 6.1.f).</li>
        </ul>
        <p>Nei casi di legittimo interesse abbiamo valutato che i tuoi diritti non prevalgano: i dati sono minimi, non collegati a te quando possibile e conservati per poco tempo. Puoi opporti in ogni momento (punto 10).</p>
      </LegalSection>

      <LegalSection title="4. Obbligo di fornire i dati">
        <p>Nome, cognome, email, regione e accettazione dei termini sono necessari per creare l’account: senza non è possibile usare il portale. Notifiche e assistente AI sono facoltativi: se non li usi, quei dati non vengono raccolti.</p>
      </LegalSection>

      <LegalSection title="5. Chi può vedere i tuoi dati">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Amministratori del portale</strong>, autorizzati e istruiti dal titolare (art. 29 GDPR e art. 2-quaterdecies del Codice privacy): vedono nome, cognome, email, regione, ruolo e data di creazione degli account, per approvarli e gestirli, e le segnalazioni. Non vedono le password né chi ha fatto le domande all’assistente.</li>
          <li><strong>Fornitori tecnici</strong> che trattano i dati per conto del titolare come responsabili (art. 28 GDPR), elencati al punto 6.</li>
          <li><strong>Autorità</strong>, solo se previsto dalla legge.</li>
        </ul>
        <p>I dati non vengono venduti, diffusi né usati per pubblicità o profilazione.</p>
      </LegalSection>

      <LegalSection title="6. Fornitori e trasferimenti fuori dall’Unione europea">
        <p>Sito, database e file sono su server nell’Unione europea (Francoforte, Germania). I fornitori sono:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Render Services Inc.</strong>: hosting del sito, su server a Francoforte.</li>
          <li><strong>Supabase Inc.</strong>: autenticazione, database e archivio file (account, password cifrate, contenuti, documenti, segnalazioni, iscrizioni alle notifiche), su server a Francoforte.</li>
          <li><strong>Cloudflare Inc.</strong>: assistente AI (risposte, ricerca per significato e trascrizione della dettatura) con il servizio Workers AI, sulla propria rete globale. Cloudflare non conserva domande, risposte e audio dopo l’elaborazione e non li usa per addestrare modelli.</li>
          <li><strong>Groq Inc.</strong>: riserva dell’assistente AI quando la quota giornaliera di Cloudflare è esaurita, su server negli Stati Uniti, con conservazione dei dati disattivata (Zero Data Retention) e senza uso per l’addestramento.</li>
          <li><strong>Google Ireland Limited</strong>: solo se usi “Accedi con Google”; per il tuo account Google resta titolare autonomo secondo la propria informativa.</li>
          <li><strong>Servizi push del browser</strong> (per esempio Google, Apple o Mozilla): ricevono le notifiche cifrate da recapitare al dispositivo.</li>
        </ul>
        <p>Render, Supabase, Cloudflare e Groq hanno sede negli Stati Uniti. Gli eventuali trasferimenti avvengono sulla base della decisione di adeguatezza della Commissione europea per le organizzazioni aderenti all’EU-U.S. Data Privacy Framework o delle clausole contrattuali standard (artt. 45 e 46 GDPR) previste negli accordi sul trattamento dei dati dei fornitori.</p>
        <p>Alcuni articoli includono video di YouTube (in modalità senza cookie) o di Instagram: quando li apri, il tuo browser si collega direttamente a quei servizi, che trattano i dati secondo le proprie informative.</p>
      </LegalSection>

      <LegalSection title="7. Per quanto tempo li conserviamo">
        <ul className="list-disc space-y-1 pl-5">
          <li>Dati dell’account, preferenze e prova dell’accettazione: finché l’account esiste. Quando lo elimini vengono cancellati anche iscrizioni push, segnalazioni e contatori dell’assistente collegati.</li>
          <li>Iscrizioni push: fino alla disattivazione delle notifiche o alla cancellazione dell’account.</li>
          <li>Audio della dettatura: mai conservato.</li>
          <li>Contatori giornalieri delle domande all’assistente: 7 giorni.</li>
          <li>Domande e risposte dell’assistente, in forma anonima: 180 giorni, poi cancellate automaticamente. Gli amministratori possono eliminarle prima.</li>
          <li>Statistiche sull’uso dell’AI (numero di richieste, esiti, consumi): senza riferimento all’utente.</li>
          <li>Versioni precedenti dei contenuti del portale: 90 giorni.</li>
          <li>Registri tecnici del server: per il periodo previsto dal fornitore di hosting, in genere pochi giorni.</li>
        </ul>
      </LegalSection>

      <LegalSection title="8. Sicurezza">
        <p>I dati viaggiano cifrati (HTTPS). Le password sono conservate solo cifrate dal fornitore di autenticazione. Il database non è accessibile dal browser: solo il server del portale vi accede, con controlli sul ruolo di chi fa la richiesta. I nuovi account devono essere approvati da un amministratore. In caso di violazione dei dati che presenti rischi per te, ti informeremo come previsto dagli articoli 33 e 34 del GDPR.</p>
      </LegalSection>

      <LegalSection title="9. Cookie e memoria del dispositivo">
        <p>Il portale usa solo cookie tecnici necessari all’accesso e la memoria del browser (locale e di sessione) per preferenze come tema, dimensione del testo, preferiti e una copia dei contenuti per caricarli più in fretta. Per questi strumenti tecnici non serve il consenso (art. 122 del Codice privacy). Non usiamo cookie di profilazione né strumenti di analisi o pubblicità.</p>
      </LegalSection>

      <LegalSection title="10. I tuoi diritti">
        <p>In qualsiasi momento puoi chiedere l’accesso ai tuoi dati, la rettifica, la cancellazione, la limitazione del trattamento e la portabilità, e puoi opporti ai trattamenti basati sul legittimo interesse (artt. 15-22 GDPR), scrivendo a {mail}. Rispondiamo entro un mese (art. 12 GDPR). Puoi revocare il consenso alle notifiche dal profilo, senza effetti sui trattamenti già svolti (art. 7.3), e cancellare l’account in autonomia dal profilo.</p>
        <p>Hai il diritto di proporre reclamo al <a className="underline" href="https://www.garanteprivacy.it" target="_blank" rel="noopener noreferrer">Garante per la protezione dei dati personali</a> (art. 77 GDPR).</p>
      </LegalSection>

      <LegalSection title="11. Età minima">
        <p>Il portale è riservato agli arbitri: per registrarti devi avere almeno {MINIMUM_AGE} anni e lo dichiari al momento della registrazione.</p>
      </LegalSection>

      <LegalSection title="12. Assistente basato sull’intelligenza artificiale">
        <p>L’assistente è un sistema di intelligenza artificiale e lo indica sempre accanto alla chat (art. 50 del Regolamento UE 2024/1689, AI Act). Risponde solo con gli articoli del portale visibili agli utenti e con i documenti ufficiali pubblicati nelle sezioni, cita sempre la fonte e, se non trova la risposta, lo dice. Non prende decisioni che ti riguardano, non ti valuta e non crea profili: non ci sono decisioni automatizzate ai sensi dell’art. 22 GDPR. Le risposte possono contenere errori: fa fede il testo ufficiale. Non inserire nelle domande dati personali tuoi o di altre persone.</p>
      </LegalSection>

      <LegalSection title="13. Dati contenuti nei documenti ufficiali">
        <p>Su richiesta di un amministratore, il portale scarica documenti pubblicati sui siti di World Taekwondo, della FITA e dei suoi organi territoriali e li conserva in un archivio riservato agli amministratori. Solo dopo revisione e approvazione un documento può essere pubblicato per gli utenti. Se un documento contiene dati di persone (per esempio i nomi di dirigenti o ufficiali di gara), quei dati provengono dalla fonte pubblica indicata nel documento stesso (art. 14 GDPR) e sono trattati solo per mostrare il documento così come pubblicato dall’ente. Gli amministratori non importano documenti con dati personali non necessari, come elenchi di atleti. Se sei citato in un documento puoi chiederne la rimozione o opporti scrivendo a {mail}.</p>
      </LegalSection>

      <LegalSection title="14. Modifiche a questa informativa">
        <p>Se l’informativa cambia, la nuova versione è pubblicata su questa pagina con la data di aggiornamento e al primo accesso successivo ti chiediamo di leggerla di nuovo. Le regole d’uso sono nei <Link className="underline" href="/termini">termini d’uso</Link>.</p>
      </LegalSection>
    </LegalPage>
  );
}
