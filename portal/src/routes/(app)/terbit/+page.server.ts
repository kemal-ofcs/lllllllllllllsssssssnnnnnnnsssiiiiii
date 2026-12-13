import crypto from 'node:crypto';
import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import {
	terbitkanLisensiBaru,
	UnpaidBeliPutusError
} from '$lib/server/license/issue';
import { hariIniWib, tambahHari } from '$lib/server/license/format';
import {
	readSigningUnlockStatus,
	setSigningUnlockCookie
} from '$lib/server/license/unlock';
import { MIN_PASSPHRASE } from '$lib/server/license/vault';
import type { Jenis } from '$lib/server/license/format';
import { KATEGORI_KLIEN } from '$lib/utils/detect';

export const load: PageServerLoad = async ({ url, locals }) => {
	const db = await getDb();
	const preselectedClientId = url.searchParams.get('clientId') ?? '';

	const [clientsRes, productsRes, presetsRes, devicesRes, websitesRes] = await Promise.all([
		db.execute(`SELECT id, name, category, pic_name, pic_wa FROM clients ORDER BY name ASC`),
		db.execute(
			`SELECT code, name, CASE WHEN encrypted_private_key IS NOT NULL THEN 1 ELSE 0 END AS has_key
			 FROM products ORDER BY code ASC`
		),
		db.execute(
			`SELECT id, product_code, name, license_type, duration_days, updates_days, kunci_mobile
			 FROM license_presets ORDER BY sort_order ASC, name ASC`
		),
		db.execute(
			`SELECT client_id, device_code, device_type, human_label
			 FROM client_devices WHERE status = 'aktif' ORDER BY device_code ASC`
		),
		db.execute(
			`SELECT client_id, domain FROM client_websites WHERE status = 'aktif' ORDER BY domain ASC`
		)
	]);

	const devicesByClient: Record<
		string,
		Array<{ code: string; type: string; label: string | null }>
	> = {};
	for (const r of devicesRes.rows) {
		const cid = String(r.client_id);
		if (!devicesByClient[cid]) devicesByClient[cid] = [];
		devicesByClient[cid]!.push({
			code: String(r.device_code),
			type: String(r.device_type),
			label: r.human_label ? String(r.human_label) : null
		});
	}

	const websitesByClient: Record<string, string[]> = {};
	for (const r of websitesRes.rows) {
		const cid = String(r.client_id);
		if (!websitesByClient[cid]) websitesByClient[cid] = [];
		websitesByClient[cid]!.push(String(r.domain));
	}

	return {
		signingUnlocked: locals.signingUnlocked,
		defaultDueDate: tambahHari(hariIniWib(), 7),
		preselectedClientId,
		clients: clientsRes.rows.map((r) => ({
			id: String(r.id),
			name: String(r.name),
			category: String(r.category),
			picName: r.pic_name ? String(r.pic_name) : null,
			picWa: r.pic_wa ? String(r.pic_wa) : null
		})),
		products: productsRes.rows.map((r) => ({
			code: String(r.code),
			name: String(r.name),
			hasKey: Number(r.has_key) === 1
		})),
		presets: presetsRes.rows.map((r) => ({
			id: String(r.id),
			productCode: r.product_code ? String(r.product_code) : null,
			name: String(r.name),
			licenseType: String(r.license_type) as Jenis,
			durationDays: r.duration_days !== null ? Number(r.duration_days) : null,
			updatesDays: Number(r.updates_days ?? 365),
			kunciMobile: Number(r.kunci_mobile ?? 0) === 1
		})),
		devicesByClient,
		websitesByClient
	};
};

export const actions: Actions = {
	issue: async ({ request, locals, cookies, url }) => {
		if (!locals.user || !locals.session) return fail(401, { error: 'Sesi tidak sah.' });

		const db = await getDb();
		const form = await request.formData();
		const clientMode = String(form.get('clientMode') ?? 'existing');
		const clientId = String(form.get('clientId') ?? '').trim();
		const newClientName = String(form.get('newClientName') ?? '').trim();
		const newClientCategory = String(form.get('newClientCategory') ?? 'Lainnya').trim();
		const newClientPicName = String(form.get('newClientPicName') ?? '').trim();
		const newClientPicWa = String(form.get('newClientPicWa') ?? '').trim();

		const productCode = String(form.get('productCode') ?? '').trim();
		const jenis = String(form.get('jenis') ?? 'sewa') as Jenis;
		const hariStr = String(form.get('hari') ?? '').trim();
		const berlakuSampai = String(form.get('berlakuSampai') ?? '').trim() || undefined;
		const updateDaysStr = String(form.get('updateDays') ?? '365').trim();
		const isTrial = form.get('isTrial') === 'on';
		const kunciMobile = form.get('kunciMobile') === 'on';

		const checkedDevices = form.getAll('selectedDevices').map(String);
		const extraDevicesRaw = String(form.get('extraDevices') ?? '');
		const extraDevices = extraDevicesRaw
			.split(/[\s,;|\r\n]+/)
			.map((s) => s.trim())
			.filter(Boolean);
		const perangkat = [...new Set([...checkedDevices, ...extraDevices])];

		const instanceWeb = String(form.get('instanceWeb') ?? '').trim() || undefined;
		const checkedWebsites = form.getAll('selectedWebsites').map(String);
		const extraWebsitesRaw = String(form.get('extraWebsites') ?? '');
		const extraWebsites = extraWebsitesRaw
			.split(/[\s,;|\r\n]+/)
			.map((s) => s.trim())
			.filter(Boolean);
		const website = [...new Set([...checkedWebsites, ...extraWebsites])];

		const createInvoiceFlag = form.get('createInvoice') === 'on';
		const invoiceAmount = Number(form.get('invoiceAmount') ?? '0');
		const invoiceDueDate = String(form.get('invoiceDueDate') ?? '').trim();
		const allowOverride = form.get('allowUnpaidOverride') === 'on';
		const overrideReason = String(form.get('overrideReason') ?? '').trim();

		const inputPassphrase = String(form.get('passphrase') ?? '');
		const unlock = readSigningUnlockStatus(cookies, locals.session.id);
		const passphrase = inputPassphrase || unlock.passphrase || '';

		if (passphrase.length < MIN_PASSPHRASE) {
			return fail(400, {
				error: `Passphrase signing minimal ${MIN_PASSPHRASE} karakter (atau buka sesi signing terlebih dahulu).`
			});
		}

		try {
			const result = await terbitkanLisensiBaru(db, {
				clientId: clientMode === 'existing' ? clientId : undefined,
				newClient:
					clientMode === 'new'
						? {
								name: newClientName,
								category: (KATEGORI_KLIEN as readonly string[]).includes(newClientCategory)
									? newClientCategory
									: 'Lainnya',
								picName: newClientPicName || null,
								picWa: newClientPicWa || null
							}
						: undefined,
				productCode,
				jenis,
				hari: jenis === 'sewa' && !berlakuSampai ? Number(hariStr || '30') : undefined,
				berlakuSampai: jenis === 'sewa' ? berlakuSampai : undefined,
				updateDays: jenis === 'beli_putus' ? Number(updateDaysStr || '365') : undefined,
				perangkat,
				kunciMobile,
				instanceWeb,
				website,
				isTrial,
				createInvoice:
					createInvoiceFlag && invoiceAmount > 0 && invoiceDueDate
						? { amountIdr: invoiceAmount, dueDate: invoiceDueDate }
						: undefined,
				allowUnpaidBeliPutusOverride: allowOverride,
				overrideReason,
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

			return { issued: result };
		} catch (err) {
			if (err instanceof UnpaidBeliPutusError) {
				return fail(409, {
					guardrailError: err.message,
					unpaidCount: err.unpaidCount,
					totalRemainingIdr: err.totalRemainingIdr
				});
			}
			return fail(400, {
				error: err instanceof Error ? err.message : 'Gagal menerbitkan lisensi.'
			});
		}
	},

	createPreset: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { presetError: 'Tidak diizinkan.' });
		const form = await request.formData();
		const name = String(form.get('presetName') ?? '').trim();
		const licenseType = String(form.get('presetType') ?? 'sewa') as Jenis;
		const durationRaw = String(form.get('presetDuration') ?? '').trim();
		const updatesDays = Number(form.get('presetUpdates') ?? '365');

		if (!name) return fail(400, { presetError: 'Nama preset wajib diisi.' });
		const durationDays =
			licenseType === 'sewa' ? Math.max(1, Number(durationRaw || '30')) : null;

		const db = await getDb();
		await db.execute({
			sql: `INSERT INTO license_presets
			      (id, product_code, name, license_type, duration_days, updates_days, default_price_idr, kunci_mobile, sort_order, created_at)
			      VALUES (?, NULL, ?, ?, ?, ?, 0, 0, 50, ?)`,
			args: [
				crypto.randomUUID(),
				name,
				licenseType,
				durationDays,
				Number.isFinite(updatesDays) && updatesDays > 0 ? updatesDays : 365,
				new Date().toISOString()
			]
		});

		return { presetMessage: `Preset "${name}" ditambahkan.` };
	},

	deletePreset: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { presetError: 'Tidak diizinkan.' });
		const form = await request.formData();
		const id = String(form.get('presetId') ?? '');
		const db = await getDb();
		await db.execute({ sql: `DELETE FROM license_presets WHERE id = ?`, args: [id] });
		return { presetMessage: 'Preset dihapus.' };
	}
};
