import { accountsClient, auth } from '../../../../lib/auth-server';

const noStore = { 'Cache-Control': 'no-store, max-age=0' };

// Con Supabase Auth l'email non viene verificata alla registrazione, quindi nessuno può
// promuoversi admin da solo: il primo admin si imposta da SQL (vedi README).
// La route resta per compatibilità con l'interfaccia e conferma solo un ruolo già assegnato.
export async function POST() {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: 'Accesso richiesto.' }, { status: 401, headers: noStore });
  try {
    const accounts = await accountsClient();
    const user = await accounts.users.getUser(userId);
    if (user.banned || user.publicMetadata.role !== 'admin') {
      return Response.json({ error: 'Non autorizzato.' }, { status: 403, headers: noStore });
    }
    return Response.json({ role: 'admin' }, { headers: noStore });
  } catch {
    return Response.json({ error: 'Impossibile verificare il ruolo.' }, { status: 503, headers: noStore });
  }
}
