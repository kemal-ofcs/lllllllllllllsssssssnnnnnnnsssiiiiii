import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { ambilMasterKey } from '../license/vault';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function encodeBase32(buf: Buffer): string {
	let bits = 0;
	let value = 0;
	let output = '';
	for (const byte of buf) {
		value = (value << 8) | byte;
		bits += 8;
		while (bits >= 5) {
			output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
			bits -= 5;
		}
	}
	if (bits > 0) {
		output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
	}
	return output;
}

export function decodeBase32(input: string): Buffer {
	const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
	let bits = 0;
	let value = 0;
	const bytes: number[] = [];
	for (const char of cleaned) {
		const idx = BASE32_ALPHABET.indexOf(char);
		if (idx === -1) throw new Error('Karakter Base32 tidak sah.');
		value = (value << 5) | idx;
		bits += 5;
		if (bits >= 8) {
			bytes.push((value >>> (bits - 8)) & 255);
			bits -= 8;
		}
	}
	return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
	return encodeBase32(crypto.randomBytes(20));
}

export function buildOtpAuthUri(accountName: string, secret: string, issuer = 'KOS Lisensi'): string {
	const label = encodeURIComponent(`${issuer}:${accountName}`);
	const params = new URLSearchParams({
		secret,
		issuer,
		algorithm: 'SHA1',
		digits: '6',
		period: '30'
	});
	return `otpauth://totp/${label}?${params.toString()}`;
}

export async function generateQrDataUrl(otpAuthUri: string): Promise<string> {
	return QRCode.toDataURL(otpAuthUri, {
		errorCorrectionLevel: 'M',
		margin: 2,
		width: 220
	});
}

export function generateTotpCode(secret: string, timestampMs = Date.now()): string {
	const counter = Math.floor(timestampMs / 1000 / 30);
	const counterBuf = Buffer.alloc(8);
	counterBuf.writeBigUInt64BE(BigInt(counter));
	const key = decodeBase32(secret);
	const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
	const offset = hmac[hmac.length - 1]! & 0x0f;
	const binary =
		((hmac[offset]! & 0x7f) << 24) |
		((hmac[offset + 1]! & 0xff) << 16) |
		((hmac[offset + 2]! & 0xff) << 8) |
		(hmac[offset + 3]! & 0xff);
	return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
	secret: string,
	code: string,
	timestampMs = Date.now(),
	windowSteps = 1
): boolean {
	const cleaned = code.replace(/\s+/g, '');
	if (!/^\d{6}$/.test(cleaned)) return false;
	const actualBuf = Buffer.from(cleaned, 'utf8');

	for (let step = -windowSteps; step <= windowSteps; step++) {
		const expected = generateTotpCode(secret, timestampMs + step * 30_000);
		const expectedBuf = Buffer.from(expected, 'utf8');
		if (crypto.timingSafeEqual(actualBuf, expectedBuf)) {
			return true;
		}
	}
	return false;
}

function deriveTotpEncryptionKey(masterKey: string): Buffer {
	return crypto.createHash('sha256').update(`kos-totp-secret-v1:${masterKey}`, 'utf8').digest();
}

export function encryptTotpSecret(
	secret: string,
	masterKeyOverride?: string
): { encryptedSecret: string; iv: string; tag: string } {
	const masterKey = ambilMasterKey(masterKeyOverride);
	const key = deriveTotpEncryptionKey(masterKey);
	const iv = crypto.randomBytes(12);
	const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
	const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
	return {
		encryptedSecret: encrypted.toString('base64'),
		iv: iv.toString('base64'),
		tag: cipher.getAuthTag().toString('base64')
	};
}

export function decryptTotpSecret(
	record: { encryptedSecret: string; iv: string; tag: string },
	masterKeyOverride?: string
): string {
	const masterKey = ambilMasterKey(masterKeyOverride);
	const key = deriveTotpEncryptionKey(masterKey);
	const decipher = crypto.createDecipheriv(
		'aes-256-gcm',
		key,
		Buffer.from(record.iv, 'base64')
	);
	decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
	const decrypted = Buffer.concat([
		decipher.update(Buffer.from(record.encryptedSecret, 'base64')),
		decipher.final()
	]);
	return decrypted.toString('utf8');
}
