// Versione dei testi legali. Cambiarla quando informativa o termini vengono modificati:
// l'accettazione salvata nei metadati dell'account fa riferimento a questa stringa.
export const LEGAL_VERSION = '2026-12-02 (rev. 3)';

// Il portale è riservato agli arbitri, che sono maggiorenni; Groq (riserva dell'assistente AI) richiede 18 anni.
export const MINIMUM_AGE = 18;

// Identità e contatto del titolare del trattamento (art. 13 GDPR), configurati nelle
// variabili d'ambiente del progetto per non legarli al codice.
export function getLegalContacts() {
  return {
    controller: process.env.PRIVACY_CONTROLLER_NAME?.trim() || '[titolare da indicare]',
    email: process.env.PRIVACY_CONTACT_EMAIL?.trim() || '[email di contatto da indicare]',
  };
}
