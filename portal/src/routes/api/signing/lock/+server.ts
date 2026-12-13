import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';
import { catatAudit } from '$lib/server/auth/audit';
import { clearSigningUnlockCookie } from '$lib/server/license/unlock';

export const POST: RequestHandler = async ({ locals, cookies }) => {
	if (!locals.session || locals.session.status !== 'active' || !locals.user) {
		return json({ ok: false, error: 'Sesi login tidak aktif.' }, { status: 401 });
	}

	clearSigningUnlockCookie(cookies);
	const db = await getDb();
	await catatAudit(db, {
		userId: locals.user.id,
		action: 'signing_locked',
		targetType: 'session',
		targetId: locals.session.id,
		ipAddress: locals.clientIp
	});

	return json({ ok: true });
};
