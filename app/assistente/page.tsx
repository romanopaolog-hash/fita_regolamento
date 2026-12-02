import { redirect } from 'next/navigation';

// L'assistente vive dentro il portale (pannello laterale o foglio dal basso):
// questo indirizzo resta per chi lo ha salvato e apre il portale con l'assistente aperto.
export default function AssistantPage() {
  redirect('/?assistente=1');
}
