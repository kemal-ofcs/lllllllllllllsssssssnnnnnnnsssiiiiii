import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';
import { kirimNotifikasiRingkasan } from '$lib/server/notify/daily-summary';

export const GET: RequestHandler = async ({ request }) => {
	const expectedSecret = (process.env.CRON_SECRET ?? '').trim();
	const authHeader = request.headers.get('authorization') ?? '';

	if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
		return json({ ok: false, error: 'Unauthorized cron request.' }, { status: 401 });
	}

	const db = await getDb();
	const result = await kirimNotifikasiRingkasan(db);
	return json({
		ok: true,
		date: result.summary.date,
		totalItems: result.summary.totalItems,
		counts: result.summary.counts,
		telegramSent: result.telegramSent,
		webhookSent: result.webhookSent,
		errors: result.errors
	});
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.session || locals.session.status !== 'active' || !locals.user) {
		return json({ ok: false, error: 'Sesi login tidak aktif.' }, { status: 401 });
	}

	let dryRun = false;
	try {
		const body = (await request.json()) as { dryRun?: boolean };
		dryRun = Boolean(body.dryRun);
	} catch {}

	const db = await getDb();
	const result = await kirimNotifikasiRingkasan(db, {
		dryRun,
		userId: locals.user.id,
		ipAddress: locals.clientIp
	});

	return json({
		ok: true,
		dryRun,
		date: result.summary.date,
		totalItems: result.summary.totalItems,
		counts: result.summary.counts,
		textMessage: result.summary.textMessage,
		telegramSent: result.telegramSent,
		webhookSent: result.webhookSent,
		errors: result.errors
	});
};
