import { createCipheriv, createECDH, createHash, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';
import { accountsClient } from './auth-server';
import { isAccountApproved } from './account-approval';
import { wantsPortalNotifications } from './account-preferences';
import { supabaseAdmin } from './supabase-admin';

const VAPID_KEY = 'vapid';
const DEVICE_PAGE = 100;
type Keys = { publicKey: string; privateKey: string };
type SubscriptionKeys = { p256dh: string; auth: string };
type DeviceRow = { endpoint: string; user_id: string; p256dh: string | null; auth: string | null };
type NewsNotice = { id: string; category: string; title: string };

export function parsePushSubscriptionKeys(value: unknown): SubscriptionKeys | null {
  if (!value || typeof value !== 'object') return null;
  const { p256dh, auth } = value as Partial<SubscriptionKeys>;
  if (typeof p256dh !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(p256dh) ||
      typeof auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(auth)) return null;
  const point = Buffer.from(p256dh, 'base64url');
  if (point.length !== 65 || point[0] !== 4 || Buffer.from(auth, 'base64url').length !== 16) return null;
  try {
    const ecdh = createECDH('prime256v1');
    ecdh.generateKeys();
    ecdh.computeSecret(point);
    return { p256dh, auth };
  } catch {
    return null;
  }
}

// RFC 8291 and RFC 8188, one final aes128gcm record.
function encryptNotice(payload: Buffer, keys: SubscriptionKeys) {
  const recipient = Buffer.from(keys.p256dh, 'base64url');
  const secret = Buffer.from(keys.auth, 'base64url');
  const ecdh = createECDH('prime256v1');
  const sender = ecdh.generateKeys();
  const shared = ecdh.computeSecret(recipient);
  const salt = randomBytes(16);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), recipient, sender]);
  const ikm = Buffer.from(hkdfSync('sha256', shared, secret, info, 32));
  const key = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const header = Buffer.alloc(21);
  salt.copy(header);
  header.writeUInt32BE(4096, 16);
  header[20] = sender.length;
  const cipher = createCipheriv('aes-128-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.update(Buffer.from([2])), cipher.final()]);
  return new Uint8Array(Buffer.concat([header, sender, ciphertext, cipher.getAuthTag()]));
}

async function readKeys(): Promise<Keys | null> {
  const { data, error } = await supabaseAdmin().from('app_secrets').select('value').eq('key', VAPID_KEY).maybeSingle();
  if (error) throw error;
  return (data?.value as Keys | undefined) ?? null;
}

export async function pushKeys(create = false): Promise<Keys | null> {
  const existing = await readKeys();
  if (existing || !create) return existing;
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' });
  if (!jwk.x || !jwk.y) throw new Error('Missing push key coordinates');
  const keys = {
    publicKey: Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url'),
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
  // insert senza sovrascrittura: se due richieste generano le chiavi insieme, vince la prima.
  const { error } = await supabaseAdmin().from('app_secrets').insert({ key: VAPID_KEY, value: keys });
  if (!error) return keys;
  const created = await readKeys();
  if (created) return created;
  throw error;
}

export function validPushEndpoint(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return null;
    const { hostname, pathname } = url;
    if (
      (hostname === 'fcm.googleapis.com' && pathname.startsWith('/fcm/send/')) ||
      (hostname === 'updates.push.services.mozilla.com' && pathname.startsWith('/wpush/')) ||
      ((hostname === 'web.push.apple.com' || hostname.endsWith('.web.push.apple.com')) && pathname.length > 1) ||
      (hostname.endsWith('.notify.windows.com') && pathname.startsWith('/w/'))
    ) return url;
  } catch {}
  return null;
}

export async function registerPushDevice(userId: string, endpoint: URL, subscriptionKeys: SubscriptionKeys) {
  const { error } = await supabaseAdmin().from('push_devices').upsert({
    endpoint: endpoint.href, user_id: userId, p256dh: subscriptionKeys.p256dh, auth: subscriptionKeys.auth,
  });
  if (error) throw error;
}

export async function sendNewsPush(notice: NewsNotice) {
  const payload = Buffer.from(JSON.stringify({
    id: notice.id.slice(0, 120), category: notice.category.slice(0, 60), title: notice.title.slice(0, 250),
  }));
  const topic = createHash('sha256').update(notice.id).digest('base64url').slice(0, 32);
  const keys = await pushKeys();
  if (!keys) return;
  const privateKey = createPrivateKey(keys.privateKey);
  const accounts = await accountsClient();
  const consent = new Map<string, Promise<boolean>>();
  const subject = process.env.SITE_URL || 'https://fita-regolamento.onrender.com';
  for (let from = 0; ; from += DEVICE_PAGE) {
    const { data, error } = await supabaseAdmin().from('push_devices')
      .select('endpoint, user_id, p256dh, auth').order('endpoint').range(from, from + DEVICE_PAGE - 1);
    if (error) throw error;
    const devices = (data ?? []) as DeviceRow[];
    for (let offset = 0; offset < devices.length; offset += 10) {
      await Promise.allSettled(devices.slice(offset, offset + 10).map(async device => {
        const endpoint = validPushEndpoint(device.endpoint);
        if (!endpoint) return;
        if (!consent.has(device.user_id)) {
          consent.set(device.user_id, accounts.users.getUser(device.user_id)
            .then(user => isAccountApproved(user) && wantsPortalNotifications(user))
            .catch(() => false));
        }
        if (!(await consent.get(device.user_id))) return;
        const subscriptionKeys = device.p256dh && device.auth ? { p256dh: device.p256dh, auth: device.auth } : null;
        const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
        const jwt = encode({ typ: 'JWT', alg: 'ES256' }) + '.' + encode({
          aud: endpoint.origin,
          exp: Math.floor(Date.now() / 1000) + 3600,
          sub: subject,
        });
        const signature = sign('sha256', Buffer.from(jwt), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
        const body = subscriptionKeys ? encryptNotice(payload, subscriptionKeys) : undefined;
        const response = await fetch(endpoint, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
          body,
          headers: {
            TTL: '86400', Urgency: 'high', Topic: topic, Authorization: 'vapid t=' + jwt + '.' + signature + ', k=' + keys.publicKey,
            ...(body ? { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' } : {}),
          },
        });
        if (response.status === 404 || response.status === 410) {
          // Iscrizione scaduta: la rimuove solo se appartiene ancora allo stesso utente.
          await supabaseAdmin().from('push_devices').delete().eq('endpoint', device.endpoint).eq('user_id', device.user_id);
        } else if (!response.ok) {
          console.warn('[news-push] Push service rejected delivery', response.status);
        }
      }));
    }
    if (devices.length < DEVICE_PAGE) break;
  }
}
