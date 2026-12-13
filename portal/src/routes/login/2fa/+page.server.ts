import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { catatAudit } from '$lib/server/auth/audit';
import {
	checkLoginRateLimit,
	recordLoginFailure,
	resetLoginRateLimit
} from '$lib/server/auth/rate-limit';
import {
	promoteSessionAfter2fa,
	SESSION_COOKIE,
	setSessionCookie
} from '$lib/server/auth/session';
import { decryptTotpSecret, verifyTotpCode } from '$lib/server/auth/totp';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.session) throw redirect(303, '/login');
	if (locals.session.status === 'active') throw redirect(303, '/');
	return {
		email: locals.user?.email ?? ''
	};
};

export const actions: Actions = {
	default: async ({ request, cookies, url, locals }) => {
		if (!locals.session || !locals.user) throw redirect(303, '/login');

		const db = await getDb();
		const rateKey = `totp:${locals.user.id}:${locals.clientIp}`;
		const limit = await checkLoginRateLimit(db, rateKey);
		if (!limit.allowed) {
			const menit = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
			return fail(429, {
				error: `Terlalu banyak kode 2FA salah. Coba lagi dalam ${menit} menit.`
			});
		}

		const form = await request.formData();
		const code = String(form.get('code') ?? '').trim();

		const totpRes = await db.execute({
			sql: `SELECT encrypted_secret, iv, tag FROM totp_secrets WHERE user_id = ?`,
			args: [locals.user.id]
		});
		const row = totpRes.rows[0];
		if (!row) {
			return fail(400, { error: 'Konfigurasi 2FA akun ini tidak ditemukan.' });
		}

		const secret = decryptTotpSecret({
			encryptedSecret: String(row.encrypted_secret),
			iv: String(row.iv),
			tag: String(row.tag)
		});

		if (!verifyTotpCode(secret, code)) {
			const afterFail = await recordLoginFailure(db, rateKey);
			await catatAudit(db, {
				userId: locals.user.id,
				action: 'login_2fa_failed',
				targetType: 'user',
				targetId: locals.user.id,
				ipAddress: locals.clientIp
			});
			return fail(400, {
				error: afterFail.allowed
					? `Kode 2FA tidak valid. Sisa percobaan: ${afterFail.remainingAttempts}.`
					: 'Terlalu banyak percobaan salah. Tunggu 15 menit sebelum mencoba lagi.'
			});
		}

		await resetLoginRateLimit(db, rateKey);
		await promoteSessionAfter2fa(db, locals.session.id);

		const token = cookies.get(SESSION_COOKIE);
		if (token) {
			setSessionCookie(cookies, token, url.protocol === 'https:', false);
		}

		await catatAudit(db, {
			userId: locals.user.id,
			action: 'login_success',
			targetType: 'user',
			targetId: locals.user.id,
			ipAddress: locals.clientIp
		});

		throw redirect(303, '/');
	}
};
