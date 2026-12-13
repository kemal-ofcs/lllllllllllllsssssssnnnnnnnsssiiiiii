import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';
import { catatAudit } from '$lib/server/auth/audit';
import {
	setSigningUnlockCookie,
	verifikasiPassphraseTerhadapVault
} from '$lib/server/license/unlock';

export const POST: RequestHandler = async ({ request, locals, cookies, url }) => {
	if (!locals.session || locals.session.status !== 'active' || !locals.user) {
		return json({ ok: false, error: 'Sesi login tidak aktif.' }, { status: 401 });
	}

	let passphrase = '';
	try {
		const body = (await request.json()) as { passphrase?: string };
		passphrase = String(body.passphrase ?? '');
	} catch {
		return json({ ok: false, error: 'Payload JSON tidak valid.' }, { status: 400 });
	}

	const db = await getDb();
	try {
		const check = await verifikasiPassphraseTerhadapVault(db, passphrase);
		const expiresAt = setSigningUnlockCookie(
			cookies,
			locals.session.id,
			passphrase,
			url.protocol === 'https:'
		);

		await catatAudit(db, {
			userId: locals.user.id,
			action: 'signing_unlocked',
			targetType: 'session',
			targetId: locals.session.id,
			detail: { checkedProducts: check.checkedProducts },
			ipAddress: locals.clientIp
		});

		return json({
			ok: true,
			expiresAt,
			checkedProducts: check.checkedProducts
		});
	} catch (err) {
		await catatAudit(db, {
			userId: locals.user.id,
			action: 'signing_unlock_failed',
			targetType: 'session',
			targetId: locals.session.id,
			ipAddress: locals.clientIp
		});
		return json(
			{
				ok: false,
				error: err instanceof Error ? err.message : 'Gagal membuka sesi signing.'
			},
			{ status: 400 }
		);
	}
};
