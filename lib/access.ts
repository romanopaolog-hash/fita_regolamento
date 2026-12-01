import 'server-only';
import { accountsClient, auth, type AccountUser } from './auth-server';
import { isAccountApproved } from './account-approval';
import { fail } from './auth-routes';

export type Access = { userId: string; user: AccountUser; isAdmin: boolean };

/**
 * Utente collegato e approvato (e admin, se richiesto).
 * Restituisce l'accesso, oppure la risposta di errore da inviare così com'è.
 */
export async function requireAccess({ admin = false } = {}): Promise<Access | Response> {
  const { userId } = await auth();
  if (!userId) return fail('Accesso richiesto.', 401);
  const user = await (await accountsClient()).users.getUser(userId).catch(() => null);
  if (!user) return fail('Profilo da completare.', 409);
  if (user.banned) return fail('Account bloccato.', 403);
  if (!isAccountApproved(user)) return fail('Il tuo account è in attesa di approvazione.', 403);
  const isAdmin = user.publicMetadata.role === 'admin';
  if (admin && !isAdmin) return fail('Permessi admin richiesti.', 403);
  return { userId, user, isAdmin };
}
