import crypto from 'node:crypto';
import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { catatAudit } from '$lib/server/auth/audit';
import { catatFollowUp } from '$lib/server/billing/followup';
import {
	bersihkanAnomaliLangganan,
	terbitkanDirectiveLangganan
} from '$lib/server/hybrid/directive';
import {
	AKSI_DIRECTIVE,
	type AksiDirective,
	alamatWebsiteSah,
	normalisasiKodePerangkat,
	POLA_KODE_INSTANCE,
	POLA_KODE_PERANGKAT
} from '$lib/server/license/format';
import {
	readSigningUnlockStatus,
	setSigningUnlockCookie
} from '$lib/server/license/unlock';
import { MIN_PASSPHRASE } from '$lib/server/license/vault';
import {
	buatLinkWa,
	KATEGORI_KLIEN,
	normalisasiWa,
	STATUS_LANGGANAN
} from '$lib/utils/detect';

export const load: PageServerLoad = async ({ params, locals }) => {
	const db = await getDb();
	const cRes = await db.execute({
		sql: `SELECT id, name, category, city, province, address, pic_name, pic_wa, email, notes, created_at
		      FROM clients WHERE id = ?`,
		args: [params.id]
	});
	const c = cRes.rows[0];
	if (!c) throw error(404, 'Instansi klien tidak ditemukan.');

	const [subsRes, licsRes, devsRes, websRes, invsRes, fuRes] = await Promise.all([
		db.execute({
			sql: `SELECT s.id, s.product_code, p.name AS product_name, s.status, s.active_license_uid,
			             s.directive_action, s.directive_seq, s.signed_directive, s.last_heartbeat_at,
			             s.last_app_version, s.last_build_date, s.last_runtime, s.last_host,
			             s.anomaly_flag, s.anomaly_reason,
			             l.license_code AS active_license_code, l.license_type AS active_license_type,
			             l.issued_date AS active_issued_date, l.expires_at AS active_expires_at,
			             l.updates_until AS active_updates_until, l.license_text AS active_license_text
			      FROM client_subscriptions s
			      JOIN products p ON p.code = s.product_code
			      LEFT JOIN licenses l ON l.uid = s.active_license_uid
			      WHERE s.client_id = ?
			      ORDER BY s.product_code ASC`,
			args: [params.id]
		}),
		db.execute({
			sql: `SELECT uid, license_code, product_code, license_type, issued_date, updates_until,
			             expires_at, devices_json, instance_web, websites_json, license_text,
			             parent_license_uid, is_legacy_duplicate
			      FROM licenses
			      WHERE client_id = ?
			      ORDER BY issued_date DESC, created_at DESC`,
			args: [params.id]
		}),
		db.execute({
			sql: `SELECT id, device_code, device_type, human_label, detected_name, status, last_seen_at
			      FROM client_devices
			      WHERE client_id = ?
			      ORDER BY status ASC, device_type ASC, device_code ASC`,
			args: [params.id]
		}),
		db.execute({
			sql: `SELECT id, domain, status, created_at
			      FROM client_websites
			      WHERE client_id = ?
			      ORDER BY status ASC, domain ASC`,
			args: [params.id]
		}),
		db.execute({
			sql: `SELECT id, invoice_number, amount_idr, paid_idr, status, due_date
			      FROM invoices
			      WHERE client_id = ?
			      ORDER BY due_date DESC, created_at DESC`,
			args: [params.id]
		}),
		db.execute({
			sql: `SELECT id, channel, message, promised_pay_date, next_follow_up_at, created_at
			      FROM follow_up_logs
			      WHERE client_id = ?
			      ORDER BY created_at DESC
			      LIMIT 15`,
			args: [params.id]
		})
	]);

	const name = String(c.name);
	const picName = c.pic_name ? String(c.pic_name) : null;
	const picWa = c.pic_wa ? String(c.pic_wa) : null;

	return {
		signingUnlocked: locals.signingUnlocked,
		client: {
			id: String(c.id),
			name,
			category: String(c.category),
			city: c.city ? String(c.city) : '',
			province: c.province ? String(c.province) : '',
			address: c.address ? String(c.address) : '',
			picName: picName ?? '',
			picWa: picWa ?? '',
			email: c.email ? String(c.email) : '',
			notes: c.notes ? String(c.notes) : '',
			waLink: buatLinkWa(picWa, `Halo Bapak/Ibu ${picName || name},`)
		},
		subscriptions: subsRes.rows.map((r) => ({
			id: String(r.id),
			productCode: String(r.product_code),
			productName: String(r.product_name),
			status: String(r.status),
			activeLicenseUid: r.active_license_uid ? String(r.active_license_uid) : null,
			activeLicenseCode: r.active_license_code ? String(r.active_license_code) : null,
			activeLicenseType: r.active_license_type ? String(r.active_license_type) : null,
			activeIssuedDate: r.active_issued_date ? String(r.active_issued_date) : null,
			activeExpiresAt: r.active_expires_at ? String(r.active_expires_at) : null,
			activeUpdatesUntil: r.active_updates_until ? String(r.active_updates_until) : null,
			activeLicenseText: r.active_license_text ? String(r.active_license_text) : null,
			directiveAction: String(r.directive_action ?? 'ok'),
			directiveSeq: Number(r.directive_seq ?? 0),
			hasSignedDirective: Boolean(r.signed_directive),
			lastHeartbeatAt: r.last_heartbeat_at ? String(r.last_heartbeat_at) : null,
			lastAppVersion: r.last_app_version ? String(r.last_app_version) : null,
			lastBuildDate: r.last_build_date ? String(r.last_build_date) : null,
			lastRuntime: r.last_runtime ? String(r.last_runtime) : null,
			lastHost: r.last_host ? String(r.last_host) : null,
			anomalyFlag: Number(r.anomaly_flag ?? 0) === 1,
			anomalyReason: r.anomaly_reason ? String(r.anomaly_reason) : null
		})),
		licenses: licsRes.rows.map((r) => ({
			uid: String(r.uid),
			licenseCode: String(r.license_code),
			productCode: String(r.product_code),
			licenseType: String(r.license_type),
			issuedDate: String(r.issued_date),
			updatesUntil: String(r.updates_until),
			expiresAt: r.expires_at ? String(r.expires_at) : null,
			devices: JSON.parse(String(r.devices_json)) as string[],
			instanceWeb: r.instance_web ? String(r.instance_web) : null,
			websites: JSON.parse(String(r.websites_json)) as string[],
			licenseText: String(r.license_text),
			isLegacyDuplicate: Number(r.is_legacy_duplicate) === 1
		})),
		devices: devsRes.rows.map((r) => ({
			id: String(r.id),
			deviceCode: String(r.device_code),
			deviceType: String(r.device_type),
			humanLabel: r.human_label ? String(r.human_label) : '',
			detectedName: r.detected_name ? String(r.detected_name) : null,
			status: String(r.status),
			lastSeenAt: r.last_seen_at ? String(r.last_seen_at) : null
		})),
		websites: websRes.rows.map((r) => ({
			id: String(r.id),
			domain: String(r.domain),
			status: String(r.status)
		})),
		invoices: invsRes.rows.map((r) => ({
			id: String(r.id),
			invoiceNumber: String(r.invoice_number),
			amountIdr: Number(r.amount_idr),
			paidIdr: Number(r.paid_idr),
			status: String(r.status),
			dueDate: String(r.due_date)
		})),
		followUps: fuRes.rows.map((r) => ({
			id: String(r.id),
			channel: String(r.channel),
			message: String(r.message),
			promisedPayDate: r.promised_pay_date ? String(r.promised_pay_date) : null,
			nextFollowUpAt: r.next_follow_up_at ? String(r.next_follow_up_at) : null,
			createdAt: String(r.created_at)
		}))
	};
};

export const actions: Actions = {
	updateClient: async ({ request, params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const db = await getDb();
		const form = await request.formData();

		const name = String(form.get('name') ?? '').trim();
		const category = String(form.get('category') ?? 'Lainnya').trim();
		const city = String(form.get('city') ?? '').trim() || null;
		const province = String(form.get('province') ?? '').trim() || null;
		const address = String(form.get('address') ?? '').trim() || null;
		const picName = String(form.get('picName') ?? '').trim() || null;
		const picWaRaw = String(form.get('picWa') ?? '').trim();
		const picWa = picWaRaw ? normalisasiWa(picWaRaw) || null : null;
		const email = String(form.get('email') ?? '').trim() || null;
		const notes = String(form.get('notes') ?? '').trim() || null;

		if (!name || name.length > 120) {
			return fail(400, { error: 'Nama instansi wajib diisi (maks 120 karakter).' });
		}
		if (!(KATEGORI_KLIEN as readonly string[]).includes(category)) {
			return fail(400, { error: 'Kategori tidak sah.' });
		}

		const normalizedName = name.toLowerCase();
		const dup = await db.execute({
			sql: `SELECT id FROM clients WHERE normalized_name = ? AND id != ?`,
			args: [normalizedName, params.id]
		});
		if (dup.rows[0]) {
			return fail(400, { error: `Nama instansi "${name}" sudah dipakai klien lain.` });
		}

		await db.execute({
			sql: `UPDATE clients
			      SET name = ?, normalized_name = ?, category = ?, city = ?, province = ?, address = ?,
			          pic_name = ?, pic_wa = ?, email = ?, notes = ?, updated_at = ?
			      WHERE id = ?`,
			args: [
				name,
				normalizedName,
				category,
				city,
				province,
				address,
				picName,
				picWa,
				email,
				notes,
				new Date().toISOString(),
				params.id
			]
		});

		await catatAudit(db, {
			userId: locals.user.id,
			action: 'client_updated',
			targetType: 'client',
			targetId: params.id,
			ipAddress: locals.clientIp
		});

		return { message: 'Profil instansi diperbarui.' };
	},

	updateSubscriptionStatus: async ({ request, params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const subId = String(form.get('subscriptionId') ?? '');
		const status = String(form.get('status') ?? '');

		if (!(STATUS_LANGGANAN as readonly string[]).includes(status)) {
			return fail(400, { error: 'Status langganan tidak dikenal.' });
		}

		const db = await getDb();
		await db.execute({
			sql: `UPDATE client_subscriptions SET status = ?, updated_at = ? WHERE id = ? AND client_id = ?`,
			args: [status, new Date().toISOString(), subId, params.id]
		});

		await catatAudit(db, {
			userId: locals.user.id,
			action: 'subscription_status_updated',
			targetType: 'subscription',
			targetId: subId,
			detail: { status },
			ipAddress: locals.clientIp
		});

		return { message: 'Status langganan diperbarui.' };
	},

	addDevice: async ({ request, params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const code = normalisasiKodePerangkat(String(form.get('deviceCode') ?? ''));
		const humanLabel = String(form.get('humanLabel') ?? '').trim() || null;

		let deviceType: 'desktop' | 'mobile' | 'web_server';
		if (POLA_KODE_INSTANCE.test(code)) {
			deviceType = 'web_server';
		} else if (POLA_KODE_PERANGKAT.test(code)) {
			deviceType = code.startsWith('A-') ? 'mobile' : 'desktop';
		} else {
			return fail(400, {
				error: 'Kode perangkat harus berformat W/L/A/M/S-XXXX-XXXX-XXXX-XXXX.'
			});
		}

		const db = await getDb();
		const now = new Date().toISOString();
		await db.execute({
			sql: `INSERT INTO client_devices (id, client_id, device_code, device_type, human_label, status, created_at, updated_at)
			      VALUES (?, ?, ?, ?, ?, 'aktif', ?, ?)
			      ON CONFLICT(client_id, device_code) DO UPDATE SET
			      human_label = COALESCE(excluded.human_label, client_devices.human_label),
			      status = 'aktif',
			      updated_at = excluded.updated_at`,
			args: [crypto.randomUUID(), params.id, code, deviceType, humanLabel, now, now]
		});

		return { message: `Perangkat ${code} ditambahkan.` };
	},

	updateDevice: async ({ request, params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const deviceId = String(form.get('deviceId') ?? '');
		const humanLabel = String(form.get('humanLabel') ?? '').trim() || null;
		const status = String(form.get('status') ?? 'aktif');

		if (!['aktif', 'diganti', 'dicabut'].includes(status)) {
			return fail(400, { error: 'Status perangkat tidak sah.' });
		}

		const db = await getDb();
		await db.execute({
			sql: `UPDATE client_devices SET human_label = ?, status = ?, updated_at = ? WHERE id = ? AND client_id = ?`,
			args: [humanLabel, status, new Date().toISOString(), deviceId, params.id]
		});

		return { message: 'Label/status perangkat disimpan.' };
	},

	addWebsite: async ({ request, params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const domain = String(form.get('domain') ?? '')
			.trim()
			.toLowerCase()
			.replace(/^https?:\/\//, '')
			.split('/')[0]
			?.split(':')[0] ?? '';

		if (!alamatWebsiteSah(domain)) {
			return fail(400, {
				error: 'Domain website tidak sah (alamat IP, localhost, skema, dan port ditolak).'
			});
		}

		const db = await getDb();
		await db.execute({
			sql: `INSERT OR IGNORE INTO client_websites (id, client_id, domain, status, created_at)
			      VALUES (?, ?, ?, 'aktif', ?)`,
			args: [crypto.randomUUID(), params.id, domain, new Date().toISOString()]
		});

		return { message: `Domain ${domain} ditambahkan.` };
	},

	toggleWebsite: async ({ request, params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const websiteId = String(form.get('websiteId') ?? '');
		const nextStatus = String(form.get('nextStatus') ?? 'aktif');

		if (!['aktif', 'nonaktif'].includes(nextStatus)) {
			return fail(400, { error: 'Status domain tidak sah.' });
		}

		const db = await getDb();
		await db.execute({
			sql: `UPDATE client_websites SET status = ? WHERE id = ? AND client_id = ?`,
			args: [nextStatus, websiteId, params.id]
		});

		return { message: 'Status domain diperbarui.' };
	},

	logFollowUp: async ({ request, params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const message = String(form.get('message') ?? '').trim();
		const promisedPayDate = String(form.get('promisedPayDate') ?? '').trim() || null;
		const nextFollowUpAt = String(form.get('nextFollowUpAt') ?? '').trim() || null;

		const db = await getDb();
		try {
			await catatFollowUp(db, {
				clientId: params.id,
				channel: 'whatsapp',
				message,
				promisedPayDate,
				nextFollowUpAt,
				userId: locals.user.id,
				ipAddress: locals.clientIp
			});
			return { message: 'Log follow-up disimpan.' };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Gagal menyimpan follow-up.'
			});
		}
	},

	signDirective: async ({ request, params, locals, cookies, url }) => {
		if (!locals.user || !locals.session) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const subscriptionId = String(form.get('subscriptionId') ?? '').trim();
		const action = String(form.get('action') ?? 'ok').trim() as AksiDirective;
		const dueDate = String(form.get('dueDate') ?? '').trim() || null;
		const message = String(form.get('message') ?? '').trim() || null;

		if (!(AKSI_DIRECTIVE as readonly string[]).includes(action)) {
			return fail(400, { error: 'Aksi directive tidak dikenal.' });
		}

		const inputPassphrase = String(form.get('passphrase') ?? '');
		const unlock = readSigningUnlockStatus(cookies, locals.session.id);
		const passphrase = inputPassphrase || unlock.passphrase || '';

		if (passphrase.length < MIN_PASSPHRASE) {
			return fail(400, {
				error: `Passphrase signing minimal ${MIN_PASSPHRASE} karakter (atau buka sesi signing terlebih dahulu).`
			});
		}

		const db = await getDb();
		const own = await db.execute({
			sql: `SELECT id FROM client_subscriptions WHERE id = ? AND client_id = ? LIMIT 1`,
			args: [subscriptionId, params.id]
		});
		if (!own.rows[0]) {
			return fail(404, { error: 'Langganan tidak ditemukan untuk klien ini.' });
		}

		try {
			const res = await terbitkanDirectiveLangganan(db, {
				subscriptionId,
				action,
				dueDate,
				message,
				passphrase,
				userId: locals.user.id,
				ipAddress: locals.clientIp
			});
			setSigningUnlockCookie(cookies, locals.session.id, passphrase, url.protocol === 'https:');
			return {
				message: `Directive ${res.action} (seq #${res.seq}) ditandatangani untuk ${res.licenseCode}.`
			};
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Gagal menandatangani directive.'
			});
		}
	},

	dismissAnomaly: async ({ request, params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const subscriptionId = String(form.get('subscriptionId') ?? '').trim();
		const db = await getDb();
		await bersihkanAnomaliLangganan(db, {
			subscriptionId,
			clientId: params.id,
			userId: locals.user.id,
			ipAddress: locals.clientIp
		});
		return { message: 'Tanda anomali dibersihkan.' };
	}
};
