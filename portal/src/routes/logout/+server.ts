import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';
import { catatAudit } from '$lib/server/auth/audit';
import { clearSessionCookie, destroySession } from '$lib/server/auth/session';
import { clearSigningUnlockCookie } from '$lib/server/license/unlock';

export const POST: RequestHandler = async ({ locals, cookies }) => {
	const db = await getDb();
	if (locals.session) {
		await destroySession(db, locals.session.id);
		await catatAudit(db, {
			userId: locals.user?.id ?? null,
			action: 'logout',
			targetType: 'session',
			targetId: locals.session.id,
			ipAddress: locals.clientIp
		});
	}
	clearSessionCookie(cookies);
	clearSigningUnlockCookie(cookies);
	throw redirect(303, '/login');
};
