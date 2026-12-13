import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import {
	ambilPengaturanApp,
	simpanPengaturanApp
} from '$lib/server/billing/followup';

export const load: PageServerLoad = async () => {
	const db = await getDb();
	return await ambilPengaturanApp(db);
};

export const actions: Actions = {
	saveBillingProfile: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const profile = {
			companyName: String(form.get('companyName') ?? '').trim() || 'Kemal Office Studio',
			tagline: String(form.get('tagline') ?? '').trim(),
			phone: String(form.get('phone') ?? '').trim(),
			email: String(form.get('email') ?? '').trim(),
			bankInfo: String(form.get('bankInfo') ?? '').trim(),
			footerNote: String(form.get('footerNote') ?? '').trim()
		};

		const db = await getDb();
		await simpanPengaturanApp(db, 'billing_profile_v1', profile, {
			userId: locals.user.id,
			ipAddress: locals.clientIp
		});

		return { message: 'Profil invoice dan rekening bank disimpan.' };
	},

	saveWaTemplates: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const templates = {
			pengingat_jatuh_tempo: String(form.get('pengingat_jatuh_tempo') ?? '').trim(),
			penagihan_lewat: String(form.get('penagihan_lewat') ?? '').trim(),
			kirim_lisensi: String(form.get('kirim_lisensi') ?? '').trim(),
			konfirmasi_lunas: String(form.get('konfirmasi_lunas') ?? '').trim()
		};

		const db = await getDb();
		await simpanPengaturanApp(db, 'wa_templates_v1', templates, {
			userId: locals.user.id,
			ipAddress: locals.clientIp
		});

		return { message: 'Template pesan WhatsApp disimpan.' };
	},

	saveNotifyConfig: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const config = {
			telegramBotToken: String(form.get('telegramBotToken') ?? '').trim(),
			telegramChatId: String(form.get('telegramChatId') ?? '').trim(),
			waWebhookUrl: String(form.get('waWebhookUrl') ?? '').trim(),
			enabled: form.get('enabled') === 'on'
		};

		const db = await getDb();
		await simpanPengaturanApp(db, 'notify_config_v1', config, {
			userId: locals.user.id,
			ipAddress: locals.clientIp
		});

		return { message: 'Konfigurasi notifikasi harian disimpan.' };
	}
};
