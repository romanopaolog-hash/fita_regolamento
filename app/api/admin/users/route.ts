import { randomBytes } from 'node:crypto';
import { auth, accountsClient } from '../../../../lib/auth-server';
import { supabaseAdmin } from '../../../../lib/supabase-admin';
import { purgeAccountData } from '../../../../lib/account-data';
import { getAccountRegion } from '../../../../lib/account-preferences';

const noStore = { 'Cache-Control': 'no-store, max-age=0' };
const PAGE_SIZE = 50;

function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!origin || !host) return false;

  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

async function requireAdmin() {
  const { userId } = await auth();
  if (!userId) {
    return { response: Response.json({ error: 'Accesso richiesto.' }, { status: 401, headers: noStore }) };
  }

  const accounts = await accountsClient();
  const currentUser = await accounts.users.getUser(userId);
  if (currentUser.banned || currentUser.publicMetadata.role !== 'admin') {
    return { response: Response.json({ error: 'Permessi admin richiesti.' }, { status: 403, headers: noStore }) };
  }

  return { accounts, userId };
}

async function countAdmins(accounts: Awaited<ReturnType<typeof accountsClient>>) {
  let offset = 0;
  let count = 0;

  while (true) {
    const page = await accounts.users.getUserList({ limit: 100, offset });
    count += page.data.filter(user => !user.banned && user.publicMetadata.role === 'admin').length;
    if (page.data.length < 100) return count;
    offset += page.data.length;
  }
}

function publicUser(user: Awaited<ReturnType<Awaited<ReturnType<typeof accountsClient>>['users']['getUser']>>) {
  return {
    id: user.id,
    name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username || 'Utente',
    email: user.emailAddresses.find(email => email.id === user.primaryEmailAddressId)?.emailAddress
      ?? user.emailAddresses[0]?.emailAddress
      ?? 'Email non disponibile',
    role: user.publicMetadata.role === 'admin' ? 'admin' : 'user',
    createdAt: user.createdAt,
    region: getAccountRegion(user.unsafeMetadata.region) || null,
  };
}

export async function GET(request: Request) {
  let access;
  try {
    access = await requireAdmin();
  } catch {
    return Response.json({ error: 'Impossibile caricare gli utenti.' }, { status: 503, headers: noStore });
  }
  if ('response' in access) return access.response;

  const params = new URL(request.url).searchParams;
  const sort = params.get('sort');
  const rawOffset = Number(params.get('offset') ?? 0);
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;

  try {
    const allUsers = [];
    let cursor = 0;
    while (true) {
      const page = await access.accounts.users.getUserList({ limit: 100, offset: cursor });
      allUsers.push(...page.data);
      if (page.data.length < 100) break;
      cursor += page.data.length;
    }
    const compare = new Intl.Collator('it', { sensitivity: 'base' }).compare;
    const users = allUsers.map(publicUser).sort((a, b) => {
      if (sort === 'registered' && a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
      if (sort === 'region') {
        const regionOrder = Number(!a.region) - Number(!b.region) || compare(a.region ?? '', b.region ?? '');
        if (regionOrder !== 0) return regionOrder;
      }
      return compare(a.name, b.name) || compare(a.email, b.email) || compare(a.id, b.id);
    });
    return Response.json({
      users: users.slice(offset, offset + PAGE_SIZE),
      nextOffset: offset + PAGE_SIZE < users.length ? offset + PAGE_SIZE : null,
    }, { headers: noStore });
  } catch {
    return Response.json({ error: 'Impossibile caricare gli utenti.' }, { status: 503, headers: noStore });
  }
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: 'Richiesta non valida.' }, { status: 403, headers: noStore });
  }

  let access;
  try {
    access = await requireAdmin();
  } catch {
    return Response.json({ error: 'Impossibile verificare i permessi admin.' }, { status: 503, headers: noStore });
  }
  if ('response' in access) return access.response;

  try {
    const body = await request.json() as { userId?: unknown; role?: unknown; resetPassword?: unknown };

    // Password dimenticata: l'admin genera una password temporanea da comunicare all'utente,
    // che poi la cambia dal profilo. Evita di dover inviare email.
    if (body.resetPassword === true && typeof body.userId === 'string' && body.userId) {
      const temporaryPassword = randomBytes(12).toString('base64url');
      const { error } = await supabaseAdmin().auth.admin.updateUserById(body.userId, { password: temporaryPassword });
      if (error) throw error;
      return Response.json({ temporaryPassword }, { headers: noStore });
    }

    if (typeof body.userId !== 'string' || !body.userId || (body.role !== 'admin' && body.role !== 'user')) {
      return Response.json({ error: 'Dati non validi.' }, { status: 400, headers: noStore });
    }
    if (body.userId === access.userId && body.role !== 'admin') {
      return Response.json({ error: 'Non puoi rimuovere il tuo ruolo admin.' }, { status: 400, headers: noStore });
    }

    const target = await access.accounts.users.getUser(body.userId);
    const wasAdmin = target.publicMetadata.role === 'admin';
    if (wasAdmin && body.role === 'user' && await countAdmins(access.accounts) <= 1) {
      return Response.json({ error: 'Deve rimanere almeno un admin.' }, { status: 409, headers: noStore });
    }

    const updated = await access.accounts.users.updateUserMetadata(body.userId, {
      publicMetadata: { ...target.publicMetadata, role: body.role },
    });
    return Response.json({ user: publicUser(updated) }, { headers: noStore });
  } catch {
    return Response.json({ error: 'Impossibile aggiornare il ruolo dell’utente.' }, { status: 503, headers: noStore });
  }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: 'Richiesta non valida.' }, { status: 403, headers: noStore });
  }

  let access;
  try {
    access = await requireAdmin();
  } catch {
    return Response.json({ error: 'Impossibile verificare i permessi admin.' }, { status: 503, headers: noStore });
  }
  if ('response' in access) return access.response;

  try {
    const body = await request.json() as { userId?: unknown };
    if (typeof body.userId !== 'string' || !body.userId) {
      return Response.json({ error: 'Utente non valido.' }, { status: 400, headers: noStore });
    }
    if (body.userId === access.userId) {
      return Response.json({ error: 'Non puoi eliminare il tuo account da questa sezione.' }, { status: 400, headers: noStore });
    }

    const target = await access.accounts.users.getUser(body.userId);
    if (!target.banned && target.publicMetadata.role === 'admin' && await countAdmins(access.accounts) <= 1) {
      return Response.json({ error: 'Deve rimanere almeno un admin.' }, { status: 409, headers: noStore });
    }

    // Il blocco revoca anche le sessioni attive.
    if (!target.banned) await access.accounts.users.banUser(body.userId);
    try {
      await purgeAccountData(body.userId);
      await access.accounts.users.deleteUser(body.userId);
    } catch (error) {
      console.error('[admin-users] Account deletion incomplete', error);
      return Response.json(
        { error: 'Accesso bloccato. L’eliminazione non è ancora completa: riprova da Gestione utenti.' },
        { status: 503, headers: noStore },
      );
    }

    return Response.json({ deletedUserId: body.userId }, { headers: noStore });
  } catch {
    return Response.json({ error: 'Impossibile eliminare l’utente.' }, { status: 503, headers: noStore });
  }
}
