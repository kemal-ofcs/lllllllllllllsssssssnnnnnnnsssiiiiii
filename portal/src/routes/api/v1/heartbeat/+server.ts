import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';
import { prosesHeartbeat } from '$lib/server/hybrid/heartbeat';

const MAKS_BODY_BYTES = 16_384;

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	const rawText = await request.text().catch(() => '');
	if (!rawText || Buffer.byteLength(rawText, 'utf8') > MAKS_BODY_BYTES) {
		return json(
			{ ok: false, message: 'Ukuran payload tidak valid.' },
			{ status: 400, headers: { 'Cache-Control': 'no-store' } }
		);
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(rawText);
	} catch {
		return json(
			{ ok: false, message: 'Payload JSON tidak sah.' },
			{ status: 400, headers: { 'Cache-Control': 'no-store' } }
		);
	}

	let clientIp: string | null = null;
	try {
		clientIp =
			request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
			getClientAddress() ||
			null;
	} catch {
		clientIp = null;
	}

	try {
		const db = await getDb();
		const result = await prosesHeartbeat(db, parsed, clientIp);
		if (!result.ok) {
			return json(result, { status: 429, headers: { 'Cache-Control': 'no-store' } });
		}
		return json(result, { status: 200, headers: { 'Cache-Control': 'no-store' } });
	} catch (err) {
		return json(
			{
				ok: false,
				message: err instanceof Error ? err.message : 'Permintaan heartbeat ditolak.'
			},
			{ status: 400, headers: { 'Cache-Control': 'no-store' } }
		);
	}
};
