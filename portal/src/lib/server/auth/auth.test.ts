import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createDbClient } from '../db/client';
import { hashPassword, verifyPassword } from './password';
import {
	checkLoginRateLimit,
	recordLoginFailure,
	resetLoginRateLimit
} from './rate-limit';
import {
	decryptTotpSecret,
	encryptTotpSecret,
	generateTotpCode,
	generateTotpSecret,
	verifyTotpCode
} from './totp';

const TEST_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('autentikasi password dan 2FA TOTP', () => {
	test('hashPassword dan verifyPassword scrypt', () => {
		const hash = hashPassword('rahasia-owner-2026');
		expect(verifyPassword('rahasia-owner-2026', hash)).toBe(true);
		expect(verifyPassword('kata-sandi-salah', hash)).toBe(false);
		expect(() => hashPassword('pendek')).toThrow();
	});

	test('TOTP RFC 6238 toleransi +-1 jendela dan enkripsi secret', () => {
		const secret = generateTotpSecret();
		const now = 1_765_600_000_000;
		const currentCode = generateTotpCode(secret, now);
		const prevCode = generateTotpCode(secret, now - 30_000);
		const oldCode = generateTotpCode(secret, now - 90_000);

		expect(verifyTotpCode(secret, currentCode, now)).toBe(true);
		expect(verifyTotpCode(secret, prevCode, now)).toBe(true);
		expect(verifyTotpCode(secret, oldCode, now)).toBe(false);

		const enc = encryptTotpSecret(secret, TEST_MASTER_KEY);
		expect(decryptTotpSecret(enc, TEST_MASTER_KEY)).toBe(secret);
	});

	test('rate limiter memblokir pada percobaan ke-5 dan reset saat berhasil', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'kos-auth-test-'));
		const db = await createDbClient(`file:${join(dir, 'test.db')}`);
		try {
			const key = 'login:127.0.0.1';
			const t0 = 1_765_600_000_000;

			for (let i = 1; i <= 4; i++) {
				const st = await recordLoginFailure(db, key, t0 + i * 1000);
				expect(st.allowed).toBe(true);
				expect(st.remainingAttempts).toBe(5 - i);
			}

			const blocked = await recordLoginFailure(db, key, t0 + 5000);
			expect(blocked.allowed).toBe(false);
			expect(blocked.remainingAttempts).toBe(0);

			const check = await checkLoginRateLimit(db, key, t0 + 6000);
			expect(check.allowed).toBe(false);

			await resetLoginRateLimit(db, key);
			const afterReset = await checkLoginRateLimit(db, key, t0 + 7000);
			expect(afterReset.allowed).toBe(true);
			expect(afterReset.remainingAttempts).toBe(5);
		} finally {
			db.close();
			try {
				rmSync(dir, { recursive: true, force: true });
			} catch {}
		}
	});
});
