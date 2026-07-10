/**
 * Envío de Web Push desde el servidor SIN dependencias nuevas (node:crypto).
 *
 * Implementa lo mínimo de los estándares que usa `web-push`:
 *  - RFC 8291: cifrado del payload con aes128gcm (ECDH P-256 + HKDF).
 *  - RFC 8292: autenticación VAPID (JWT ES256 firmado con la clave privada).
 *
 * Usa las claves ya existentes en el entorno (`NEXT_PUBLIC_VAPID_PUBLIC_KEY` /
 * `VAPID_PRIVATE_KEY`, generadas con `npx web-push generate-vapid-keys`) y las
 * suscripciones registradas por `/api/push/subscribe`. El payload JSON
 * `{ title, body, url }` es el formato que ya espera el handler `push` de
 * `public/sw.js`.
 *
 * Todo es best-effort: si no hay claves o el envío falla, se registra y se
 * sigue — una notificación nunca debe romper la acción que la dispara.
 */

import crypto from 'node:crypto';
import pool from '@/lib/db';
import { logError, logWarn } from '@/lib/logger';

export interface PushMessage {
  title: string;
  body: string;
  /** Ruta que abre la notificación al tocarla. */
  url?: string;
}

function b64url(buf: Buffer): string {
  return buf.toString('base64url');
}

/** JWT ES256 para la cabecera `Authorization: vapid t=..., k=...` (RFC 8292). */
function vapidJwt(audience: string, publicKey: Buffer, privateKeyScalar: Buffer): string {
  const header = b64url(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = b64url(
    Buffer.from(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: process.env.VAPID_SUBJECT || 'mailto:soporte@trainingday.app',
      })
    )
  );
  const signingInput = `${header}.${payload}`;

  // La clave privada VAPID es el escalar de 32 bytes en base64url; la pública,
  // el punto EC sin comprimir (0x04 | X | Y). Con ambos se arma un JWK P-256.
  const key = crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: b64url(privateKeyScalar),
      x: b64url(publicKey.subarray(1, 33)),
      y: b64url(publicKey.subarray(33, 65)),
    },
    format: 'jwk',
  });
  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key,
    dsaEncoding: 'ieee-p1363', // JWT ES256 usa r||s, no DER
  });
  return `${signingInput}.${b64url(signature)}`;
}

/** Cifra el payload para una suscripción concreta (RFC 8291, aes128gcm). */
function encryptPayload(payload: string, p256dhB64: string, authB64: string): Buffer {
  const uaPublic = Buffer.from(p256dhB64, 'base64url'); // punto EC del navegador (65 bytes)
  const authSecret = Buffer.from(authB64, 'base64url'); // secreto compartido (16 bytes)

  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(uaPublic);

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));

  const salt = crypto.randomBytes(16);
  const cek = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16)
  );
  const nonce = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12)
  );

  // Un único registro: payload + delimitador 0x02 (último registro).
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.concat([Buffer.from(payload, 'utf8'), Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  // Cabecera del body aes128gcm: salt(16) | record_size(4) | idlen(1) | keyid(as_public)
  const bodyHeader = Buffer.concat([
    salt,
    Buffer.from([0, 0, 16, 0]), // record size = 4096
    Buffer.from([asPublic.length]),
    asPublic,
  ]);
  return Buffer.concat([bodyHeader, ciphertext]);
}

/**
 * Envía una notificación push a TODAS las suscripciones del usuario.
 * No lanza nunca: los fallos se loguean y las suscripciones caducadas
 * (404/410 del push service) se eliminan para no reintentarlas.
 */
export async function sendPushToUser(userId: string, message: PushMessage): Promise<void> {
  const publicKeyB64 = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKeyB64 = process.env.VAPID_PRIVATE_KEY;
  if (!publicKeyB64 || !privateKeyB64) return; // push no configurado: no-op

  let rows: { id: string; endpoint: string; p256dh: string; auth: string }[];
  try {
    const result = await pool.query(
      'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1',
      [userId]
    );
    rows = result.rows;
  } catch (err) {
    logError('push-server/load', err, { userId });
    return;
  }
  if (rows.length === 0) return;

  const publicKey = Buffer.from(publicKeyB64, 'base64url');
  const privateKey = Buffer.from(privateKeyB64, 'base64url');
  const payload = JSON.stringify({
    title: message.title,
    body: message.body,
    url: message.url ?? '/dashboard',
  });

  await Promise.all(
    rows.map(async (sub) => {
      try {
        const audience = new URL(sub.endpoint).origin;
        const jwt = vapidJwt(audience, publicKey, privateKey);
        const body = encryptPayload(payload, sub.p256dh, sub.auth);

        const res = await fetch(sub.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Encoding': 'aes128gcm',
            TTL: '86400',
            Urgency: 'normal',
            Authorization: `vapid t=${jwt}, k=${publicKeyB64}`,
          },
          body: new Uint8Array(body),
        });

        if (res.status === 404 || res.status === 410) {
          // Suscripción caducada: limpiarla evita reintentos eternos.
          await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id]);
        } else if (!res.ok) {
          logWarn('push-server/send', `push service respondió ${res.status}`, {
            endpoint: sub.endpoint.slice(0, 60),
          });
        }
      } catch (err) {
        logError('push-server/send', err);
      }
    })
  );
}
