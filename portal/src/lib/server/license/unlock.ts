import crypto from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import type { Client } from '@libsql/client';
import { ambilMasterKey, dekripsiKunciPrivat, validasiPassphraseSigning } from './vault';

export const SIGNING_UNLOCK_COOKIE = 'kos_signing_unlock';
export const DEFAULT_UNLOCK_TTL_SECONDS = 15 * 60;

type UnlockPayload = {
	passphrase: string;
	expiresAt: number;
};

export type SigningUnlockStatus = {
	unlocked: boolean;
	expiresAt: number | null;
	remainingSeconds: number;
	passphrase: string | null;
};

function deriveUnlockKey(masterKey: string): Buffer {
	return crypto.createHash('sha256').update(`kos-signing-unlock-v1:${masterKey}`, 'utf8').digest();
}

export function bungkusUnlockToken(
	sessionId: string,
	passphrase: string,
	ttlSeconds = DEFAULT_UNLOCK_TTL_SECONDS,
	masterKeyOverride?: string
): { token: string; expiresAt: number } {
	validasiPassphraseSigning(passphrase);
	const masterKey = ambilMasterKey(masterKeyOverride);
	const key = deriveUnlockKey(masterKey);
	const iv = crypto.randomBytes(12);
	const expiresAt = Date.now() + ttlSeconds * 1000;
	const plaintext = Buffer.from(JSON.stringify({ passphrase, expiresAt } satisfies UnlockPayload), 'utf8');

	const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
	cipher.setAAD(Buffer.from(sessionId, 'utf8'));
	const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
	const tag = cipher.getAuthTag();

	const token = `${iv.toString('base64url')}.${encrypted.toString('base64url')}.${tag.toString('base64url')}`;
	return { token, expiresAt };
}

export function bukaUnlockToken(
	token: string,
	sessionId: string,
	masterKeyOverride?: string
): UnlockPayload | null {
	try {
		const parts = token.split('.');
		if (parts.length !== 3) return null;
		const [ivB64, encB64, tagB64] = parts as [string, string, string];
		const masterKey = ambilMasterKey(masterKeyOverride);
		const key = deriveUnlockKey(masterKey);

		const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
		decipher.setAAD(Buffer.from(sessionId, 'utf8'));
		decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
		const decrypted = Buffer.concat([
			decipher.update(Buffer.from(encB64, 'base64url')),
			decipher.final()
		]);
		const parsed = JSON.parse(decrypted.toString('utf8')) as UnlockPayload;
		if (typeof parsed.passphrase !== 'string' || typeof parsed.expiresAt !== 'number') {
			return null;
		}
		if (parsed.expiresAt <= Date.now()) {
			return null;
		}
		return parsed;
	} catch {
		return null;
	}
}

export function setSigningUnlockCookie(
	cookies: Cookies,
	sessionId: string,
	passphrase: string,
	isProd: boolean,
	ttlSeconds = DEFAULT_UNLOCK_TTL_SECONDS
): number {
	const { token, expiresAt } = bungkusUnlockToken(sessionId, passphrase, ttlSeconds);
	cookies.set(SIGNING_UNLOCK_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: isProd,
		maxAge: ttlSeconds
	});
	return expiresAt;
}

export function clearSigningUnlockCookie(cookies: Cookies): void {
	cookies.delete(SIGNING_UNLOCK_COOKIE, { path: '/' });
}

export function readSigningUnlockStatus(cookies: Cookies, sessionId: string | null): SigningUnlockStatus {
	if (!sessionId) {
		return { unlocked: false, expiresAt: null, remainingSeconds: 0, passphrase: null };
	}
	const token = cookies.get(SIGNING_UNLOCK_COOKIE);
	if (!token) {
		return { unlocked: false, expiresAt: null, remainingSeconds: 0, passphrase: null };
	}
	const payload = bukaUnlockToken(token, sessionId);
	if (!payload) {
		return { unlocked: false, expiresAt: null, remainingSeconds: 0, passphrase: null };
	}
	const remainingSeconds = Math.max(0, Math.floor((payload.expiresAt - Date.now()) / 1000));
	return {
		unlocked: true,
		expiresAt: payload.expiresAt,
		remainingSeconds,
		passphrase: payload.passphrase
	};
}

/**
 * Jika sudah ada produk dengan kunci terenkripsi di vault, pastikan passphrase
 * berhasil mendekripsi minimal satu kunci tersebut.
 */
export async function verifikasiPassphraseTerhadapVault(
	db: Client,
	passphrase: string
): Promise<{ checkedProducts: number }> {
	validasiPassphraseSigning(passphrase);
	const res = await db.execute(
		`SELECT code, public_key_hex, encrypted_private_key, key_salt, key_iv, key_tag
		 FROM products
		 WHERE encrypted_private_key IS NOT NULL
		   AND key_salt IS NOT NULL
		   AND key_iv IS NOT NULL
		   AND key_tag IS NOT NULL`
	);

	if (res.rows.length === 0) {
		return { checkedProducts: 0 };
	}

	let matched = 0;
	for (const row of res.rows) {
		try {
			dekripsiKunciPrivat(
				{
					encryptedPrivateKey: String(row.encrypted_private_key),
					keySalt: String(row.key_salt),
					keyIv: String(row.key_iv),
					keyTag: String(row.key_tag)
				},
				passphrase,
				String(row.public_key_hex)
			);
			matched++;
		} catch {
			// Lanjut cek produk lain, karena produk berbeda bisa memakai passphrase berbeda
		}
	}

	if (matched === 0) {
		throw new Error('Passphrase tidak cocok dengan kunci produk mana pun di vault.');
	}

	return { checkedProducts: matched };
}
