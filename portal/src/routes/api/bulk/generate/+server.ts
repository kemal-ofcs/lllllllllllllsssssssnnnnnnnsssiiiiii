import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';
import {
	type BulkRowInput,
	eksekusiBulkDanZip,
	parseBulkCsv
} from '$lib/server/license/bulk';
import { readSigningUnlockStatus } from '$lib/server/license/unlock';
import { MIN_PASSPHRASE } from '$lib/server/license/vault';

export const POST: RequestHandler = async ({ request, locals, cookies }) => {
	if (!locals.session || locals.session.status !== 'active' || !locals.user) {
		return json({ ok: false, error: 'Sesi login tidak aktif.' }, { status: 401 });
	}

	let body: { rows?: BulkRowInput[]; csvText?: string; passphrase?: string };
	try {
		body = (await request.json()) as {
			rows?: BulkRowInput[];
			csvText?: string;
			passphrase?: string;
		};
	} catch {
		return json({ ok: false, error: 'Payload JSON tidak valid.' }, { status: 400 });
	}

	const unlock = readSigningUnlockStatus(cookies, locals.session.id);
	const passphrase = body.passphrase || unlock.passphrase || '';
	if (passphrase.length < MIN_PASSPHRASE) {
		return json(
			{
				ok: false,
				error: `Passphrase signing minimal ${MIN_PASSPHRASE} karakter (atau buka sesi signing terlebih dahulu).`
			},
			{ status: 400 }
		);
	}

	const rows = body.csvText ? parseBulkCsv(body.csvText) : (body.rows ?? []);
	if (rows.length === 0) {
		return json({ ok: false, error: 'Tidak ada baris untuk diterbitkan.' }, { status: 400 });
	}

	const db = await getDb();
	try {
		const result = await eksekusiBulkDanZip(db, {
			rows,
			passphrase,
			userId: locals.user.id,
			ipAddress: locals.clientIp
		});

		return json({
			ok: true,
			count: result.items.length,
			zipFileName: result.zipFileName,
			zipBase64: Buffer.from(result.zipBytes).toString('base64'),
			items: result.items.map((item) => ({
				uid: item.uid,
				licenseCode: item.licenseCode,
				productCode: item.productCode,
				clientId: item.clientId,
				holderName: item.holderName,
				fileName: item.fileName,
				waLink: item.waLink,
				expiresAt: item.lisensi.berlaku_sampai
			}))
		});
	} catch (err) {
		return json(
			{
				ok: false,
				error: err instanceof Error ? err.message : 'Gagal menerbitkan lisensi massal.'
			},
			{ status: 400 }
		);
	}
};
