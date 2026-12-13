import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { hariIniWib, periksaLisensi } from '$lib/server/license/format';
import { perpanjangLisensi } from '$lib/server/license/issue';
import {
	readSigningUnlockStatus,
	setSigningUnlockCookie
} from '$lib/server/license/unlock';
import { MIN_PASSPHRASE } from '$lib/server/license/vault';

export const load: PageServerLoad = async ({ params, locals }) => {
	const db = await getDb();
	const res = await db.execute({
		sql: `SELECT l.uid, l.license_code, l.product_code, l.client_id, l.license_text,
		             l.is_legacy_duplicate, p.name AS product_name, p.public_key_hex,
		             c.name AS client_name
		      FROM licenses l
		      JOIN products p ON p.code = l.product_code
		      JOIN clients c ON c.id = l.client_id
		      WHERE l.uid = ?`,
		args: [params.uid]
	});
	const row = res.rows[0];
	if (!row) throw error(404, 'Lisensi tidak ditemukan.');

	const verified = periksaLisensi(String(row.license_text), String(row.public_key_hex));

	const devsRes = await db.execute({
		sql: `SELECT device_code, device_type, human_label
		      FROM client_devices
		      WHERE client_id = ? AND status = 'aktif'
		      ORDER BY device_code ASC`,
		args: [String(row.client_id)]
	});

	return {
		signingUnlocked: locals.signingUnlocked,
		todayWib: hariIniWib(),
		uid: String(row.uid),
		clientId: String(row.client_id),
		clientName: String(row.client_name),
		productName: String(row.product_name),
		isLegacyDuplicate: Number(row.is_legacy_duplicate) === 1,
		oldLicense: verified,
		clientDevices: devsRes.rows.map((r) => ({
			code: String(r.device_code),
			type: String(r.device_type),
			label: r.human_label ? String(r.human_label) : null
		}))
	};
};

export const actions: Actions = {
	default: async ({ request, params, locals, cookies, url }) => {
		if (!locals.user || !locals.session) return fail(401, { error: 'Sesi tidak sah.' });

		const form = await request.formData();
		const modeDurasi = String(form.get('modeDurasi') ?? 'hari');
		const hariStr = String(form.get('hari') ?? '').trim();
		const berlakuSampai = String(form.get('berlakuSampai') ?? '').trim() || undefined;
		const kunciMobile = form.get('kunciMobile') === 'on';

		const selectedDevices = form.getAll('selectedDevices').map(String);
		const extraDevicesRaw = String(form.get('extraDevices') ?? '');
		const extraDevices = extraDevicesRaw
			.split(/[\s,;|\r\n]+/)
			.map((s) => s.trim())
			.filter(Boolean);
		const replacePerangkat = [...new Set([...selectedDevices, ...extraDevices])];

		const instanceWeb = String(form.get('instanceWeb') ?? '').trim();
		const websitesRaw = String(form.get('websites') ?? '');
		const replaceWebsite = websitesRaw
			.split(/[\s,;|\r\n]+/)
			.map((s) => s.trim())
			.filter(Boolean);

		const inputPassphrase = String(form.get('passphrase') ?? '');
		const unlock = readSigningUnlockStatus(cookies, locals.session.id);
		const passphrase = inputPassphrase || unlock.passphrase || '';

		if (passphrase.length < MIN_PASSPHRASE) {
			return fail(400, {
				error: `Passphrase signing minimal ${MIN_PASSPHRASE} karakter (atau buka sesi signing terlebih dahulu).`
			});
		}

		const db = await getDb();
		try {
			const renewed = await perpanjangLisensi(db, {
				oldLicenseUid: params.uid,
				hari: modeDurasi === 'hari' && hariStr ? Number(hariStr) : undefined,
				berlakuSampai: modeDurasi === 'tanggal' ? berlakuSampai : undefined,
				replacePerangkat,
				instanceWeb: instanceWeb || undefined,
				clearInstanceWeb: instanceWeb.length === 0,
				replaceWebsite: instanceWeb ? replaceWebsite : [],
				kunciMobile,
				passphrase,
				userId: locals.user.id,
				ipAddress: locals.clientIp
			});

			setSigningUnlockCookie(
				cookies,
				locals.session.id,
				passphrase,
				url.protocol === 'https:'
			);

			return { renewed };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Gagal memperpanjang lisensi.'
			});
		}
	}
};
