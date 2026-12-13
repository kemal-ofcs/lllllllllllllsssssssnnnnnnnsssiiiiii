import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';
import {
	type BulkRowInput,
	parseBulkCsv,
	validasiBarisMassal
} from '$lib/server/license/bulk';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.session || locals.session.status !== 'active') {
		return json({ ok: false, error: 'Sesi login tidak aktif.' }, { status: 401 });
	}

	let body: { rows?: BulkRowInput[]; csvText?: string };
	try {
		body = (await request.json()) as { rows?: BulkRowInput[]; csvText?: string };
	} catch {
		return json({ ok: false, error: 'Payload JSON tidak valid.' }, { status: 400 });
	}

	const rows = body.csvText ? parseBulkCsv(body.csvText) : (body.rows ?? []);
	if (rows.length === 0) {
		return json({ ok: false, error: 'Tidak ada baris data yang valid untuk diperiksa.' }, { status: 400 });
	}

	const db = await getDb();
	const preview = await validasiBarisMassal(db, rows);
	return json({ ok: true, ...preview });
};
