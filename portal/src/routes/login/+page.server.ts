import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { catatAudit } from '$lib/server/auth/audit';
import { verifyPassword } from '$lib/server/auth/password';
import {
	checkLoginRateLimit,
	recordLoginFailure,
	resetLoginRateLimit
} from '$lib/server/auth/rate-limit';
import { createSession, setSessionCookie } from '$lib/server/auth/session';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.hasOwner) throw redirect(303, '/setup');
	if (locals.session?.status === 'active') throw redirect(303, '/');
	if (locals.session?.status === 'pending_2fa') throw redirect(303, '/login/2fa');
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies, url, locals }) => {
		const db = await getDb();
		const form = await request.formData();
		const email = String(form.get('email') ?? '').trim().toLowerCase();
		const password = String(form.get('password') ?? '');

		const rateKey = `login:${locals.clientIp}`;
		const limit = await checkLoginRateLimit(db, rateKey);
		if (!limit.allowed) {
			const menit = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
			return fail(429, {
				error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${menit} menit.`,
				email
			});
		}

		const userRes = await db.execute({
			sql: `SELECT id, email, password_hash, totp_enabled FROM users WHERE email = ?`,
			args: [email]
		});
		const row = userRes.rows[0];

		if (!row || !verifyPassword(password, String(row.password_hash))) {
			const afterFail = await recordLoginFailure(db, rateKey);
			await catatAudit(db, {
				action: 'login_failed',
				targetType: 'user',
				targetId: email || null,
				detail: { remainingAttempts: afterFail.remainingAttempts },
				ipAddress: locals.clientIp
			});
			const msg = afterFail.allowed
				? `Email atau kata sandi salah. Sisa percobaan: ${afterFail.remainingAttempts}.`
				: 'Terlalu banyak percobaan gagal. Akun dikunci sementara selama 15 menit.';
			return fail(400, { error: msg, email });
		}

		await resetLoginRateLimit(db, rateKey);
		const userId = String(row.id);
		const needs2fa = Number(row.totp_enabled) === 1;

		const { token } = await createSession(db, {
			userId,
			status: needs2fa ? 'pending_2fa' : 'active',
			ipAddress: locals.clientIp,
			userAgent: request.headers.get('user-agent')
		});

		setSessionCookie(cookies, token, url.protocol === 'https:', needs2fa);

		if (needs2fa) {
			throw redirect(303, '/login/2fa');
		}

		await catatAudit(db, {
			userId,
			action: 'login_success',
			targetType: 'user',
			targetId: userId,
			ipAddress: locals.clientIp
		});
		throw redirect(303, '/');
	}
};
