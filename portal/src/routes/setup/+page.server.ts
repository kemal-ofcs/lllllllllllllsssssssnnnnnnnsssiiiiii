import crypto from 'node:crypto';
import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { catatAudit } from '$lib/server/auth/audit';
import { hashPassword, MIN_PASSWORD_LENGTH } from '$lib/server/auth/password';
import { createSession, setSessionCookie } from '$lib/server/auth/session';
import {
	buildOtpAuthUri,
	encryptTotpSecret,
	generateQrDataUrl,
	generateTotpSecret,
	verifyTotpCode
} from '$lib/server/auth/totp';

export const load: PageServerLoad = async ({ locals, cookies, url }) => {
	if (locals.hasOwner) {
		throw redirect(303, '/login');
	}

	let secret = cookies.get('kos_setup_totp');
	if (!secret || !/^[A-Z2-7]{16,}$/.test(secret)) {
		secret = generateTotpSecret();
		cookies.set('kos_setup_totp', secret, {
			path: '/setup',
			httpOnly: true,
			sameSite: 'lax',
			secure: url.protocol === 'https:',
			maxAge: 1800
		});
	}

	const uri = buildOtpAuthUri('owner@kemalofficestudio', secret);
	const qrDataUrl = await generateQrDataUrl(uri);

	return {
		totpSecret: secret,
		qrDataUrl
	};
};

export const actions: Actions = {
	default: async ({ request, cookies, url, locals }) => {
		const db = await getDb();
		const existing = await db.execute(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'owner'`);
		if (Number(existing.rows[0]?.cnt ?? 0) > 0) {
			throw redirect(303, '/login');
		}

		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const email = String(form.get('email') ?? '').trim().toLowerCase();
		const password = String(form.get('password') ?? '');
		const confirmPassword = String(form.get('confirmPassword') ?? '');
		const totpCode = String(form.get('totpCode') ?? '').trim();
		const totpSecret = cookies.get('kos_setup_totp') ?? '';

		if (name.length < 2) {
			return fail(400, { error: 'Nama lengkap minimal 2 karakter.', name, email });
		}
		if (!email.includes('@') || email.length < 5) {
			return fail(400, { error: 'Alamat email tidak valid.', name, email });
		}
		if (password.length < MIN_PASSWORD_LENGTH) {
			return fail(400, {
				error: `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`,
				name,
				email
			});
		}
		if (password !== confirmPassword) {
			return fail(400, { error: 'Konfirmasi kata sandi tidak cocok.', name, email });
		}
		if (!totpSecret) {
			return fail(400, {
				error: 'Sesi QR 2FA kedaluwarsa. Muat ulang halaman untuk membuat ulang.',
				name,
				email
			});
		}
		if (!verifyTotpCode(totpSecret, totpCode)) {
			return fail(400, {
				error: 'Kode 2FA (6 digit) tidak cocok. Pastikan jam perangkat akurat.',
				name,
				email
			});
		}

		const userId = crypto.randomUUID();
		const now = new Date().toISOString();
		const passwordHash = hashPassword(password);
		const encTotp = encryptTotpSecret(totpSecret);

		await db.execute({
			sql: `INSERT INTO users (id, email, name, password_hash, role, totp_enabled, created_at, updated_at)
			      VALUES (?, ?, ?, ?, 'owner', 1, ?, ?)`,
			args: [userId, email, name, passwordHash, now, now]
		});

		await db.execute({
			sql: `INSERT INTO totp_secrets (user_id, encrypted_secret, iv, tag, verified_at, created_at)
			      VALUES (?, ?, ?, ?, ?, ?)`,
			args: [userId, encTotp.encryptedSecret, encTotp.iv, encTotp.tag, now, now]
		});

		const { token } = await createSession(db, {
			userId,
			status: 'active',
			ipAddress: locals.clientIp,
			userAgent: request.headers.get('user-agent')
		});

		cookies.delete('kos_setup_totp', { path: '/setup' });
		setSessionCookie(cookies, token, url.protocol === 'https:', false);

		await catatAudit(db, {
			userId,
			action: 'owner_setup',
			targetType: 'user',
			targetId: userId,
			detail: { email },
			ipAddress: locals.clientIp
		});

		throw redirect(303, '/');
	}
};
