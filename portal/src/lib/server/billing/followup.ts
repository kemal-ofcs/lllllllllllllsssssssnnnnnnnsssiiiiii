import crypto from 'node:crypto';
import type { Client } from '@libsql/client';
import { catatAudit } from '../auth/audit';
import { hariIniWib, tambahHari } from '../license/format';
import { buatLinkWa, formatRupiah, isiTemplateWa } from '$lib/utils/detect';

export type WaTemplates = {
	pengingat_jatuh_tempo: string;
	penagihan_lewat: string;
	kirim_lisensi: string;
	konfirmasi_lunas: string;
};

export type BillingProfile = {
	companyName: string;
	tagline: string;
	phone: string;
	email: string;
	bankInfo: string;
	footerNote: string;
};

export type NotifyConfig = {
	telegramBotToken: string;
	telegramChatId: string;
	waWebhookUrl: string;
	enabled: boolean;
};

export const DEFAULT_WA_TEMPLATES: WaTemplates = {
	pengingat_jatuh_tempo:
		'Halo Bapak/Ibu {pic} ({instansi}), kami dari Kemal Office Studio mengingatkan bahwa langganan/tagihan {produk} akan jatuh tempo pada {jatuh_tempo} sebesar {nominal}. Terima kasih.',
	penagihan_lewat:
		'Halo Bapak/Ibu {pic} ({instansi}), tagihan {nomor_invoice} untuk {produk} sebesar {nominal} telah melewati jatuh tempo ({jatuh_tempo}). Mohon konfirmasi pembayarannya. Terima kasih.',
	kirim_lisensi:
		'Halo Bapak/Ibu {pic} ({instansi}), berikut lisensi {produk} ({kode_lisensi}) yang siap digunakan. Silakan tempel di menu Lisensi aplikasi atau klik Sinkronkan Status.',
	konfirmasi_lunas:
		'Terima kasih Bapak/Ibu {pic} ({instansi}), pembayaran untuk tagihan {nomor_invoice} ({produk}) sebesar {nominal} telah kami terima lunas.'
};

export const DEFAULT_BILLING_PROFILE: BillingProfile = {
	companyName: 'Kemal Office Studio',
	tagline: 'Solusi Perangkat Lunak Sekolah & Perusahaan',
	phone: '08xxxxxxxxxx',
	email: 'admin@kemalofficestudio.id',
	bankInfo: 'Silakan atur nomor rekening bank di menu Pengaturan Portal.',
	footerNote: 'Mohon cantumkan nomor invoice saat melakukan transfer.'
};

export const DEFAULT_NOTIFY_CONFIG: NotifyConfig = {
	telegramBotToken: '',
	telegramChatId: '',
	waWebhookUrl: '',
	enabled: false
};

async function readSettingJson<T>(db: Client, key: string, fallback: T): Promise<T> {
	const res = await db.execute({
		sql: `SELECT value FROM app_settings WHERE key = ?`,
		args: [key]
	});
	const raw = res.rows[0]?.value ? String(res.rows[0].value) : null;
	if (!raw) return { ...fallback };
	try {
		return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
	} catch {
		return { ...fallback };
	}
}

export async function ambilPengaturanApp(db: Client): Promise<{
	waTemplates: WaTemplates;
	billingProfile: BillingProfile;
	notifyConfig: NotifyConfig;
}> {
	const [waTemplates, billingProfile, notifyConfig] = await Promise.all([
		readSettingJson(db, 'wa_templates_v1', DEFAULT_WA_TEMPLATES),
		readSettingJson(db, 'billing_profile_v1', DEFAULT_BILLING_PROFILE),
		readSettingJson(db, 'notify_config_v1', DEFAULT_NOTIFY_CONFIG)
	]);
	return { waTemplates, billingProfile, notifyConfig };
}

export async function simpanPengaturanApp(
	db: Client,
	key: 'wa_templates_v1' | 'billing_profile_v1' | 'notify_config_v1',
	value: Record<string, unknown>,
	meta?: { userId?: string | null; ipAddress?: string | null }
): Promise<void> {
	await db.execute({
		sql: `INSERT INTO app_settings (key, value, updated_at)
		      VALUES (?, ?, ?)
		      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
		args: [key, JSON.stringify(value), new Date().toISOString()]
	});

	await catatAudit(db, {
		userId: meta?.userId ?? null,
		action: 'settings_updated',
		targetType: 'app_settings',
		targetId: key,
		ipAddress: meta?.ipAddress ?? null
	});
}

export async function catatFollowUp(
	db: Client,
	input: {
		clientId: string;
		subscriptionId?: string | null;
		channel: string;
		templateKey?: string | null;
		message: string;
		promisedPayDate?: string | null;
		nextFollowUpAt?: string | null;
		userId?: string | null;
		ipAddress?: string | null;
	}
): Promise<{ id: string }> {
	const cleanMsg = input.message.trim();
	if (!cleanMsg) throw new Error('Catatan/pesan follow-up wajib diisi.');

	const id = crypto.randomUUID();
	const now = new Date().toISOString();

	await db.execute({
		sql: `INSERT INTO follow_up_logs
		      (id, client_id, subscription_id, channel, template_key, message, promised_pay_date, next_follow_up_at, created_at)
		      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		args: [
			id,
			input.clientId,
			input.subscriptionId ?? null,
			input.channel,
			input.templateKey ?? null,
			cleanMsg,
			input.promisedPayDate?.trim() || null,
			input.nextFollowUpAt?.trim() || null,
			now
		]
	});

	if (input.subscriptionId && input.nextFollowUpAt?.trim()) {
		await db.execute({
			sql: `UPDATE client_subscriptions SET next_follow_up_at = ?, updated_at = ? WHERE id = ?`,
			args: [input.nextFollowUpAt.trim(), now, input.subscriptionId]
		});
	}

	await catatAudit(db, {
		userId: input.userId ?? null,
		action: 'follow_up_logged',
		targetType: 'client',
		targetId: input.clientId,
		detail: { channel: input.channel, nextFollowUpAt: input.nextFollowUpAt ?? null },
		ipAddress: input.ipAddress ?? null
	});

	return { id };
}

export type FollowUpQueueBucket =
	| 'lewat'
	| 'h1'
	| 'h3'
	| 'h7'
	| 'h14'
	| 'followup_hari_ini';

export type FollowUpQueueItem = {
	kind: 'invoice' | 'subscription' | 'followup';
	bucket: FollowUpQueueBucket;
	bucketLabel: string;
	priority: number;
	dueDate: string;
	clientId: string;
	clientName: string;
	picName: string | null;
	picWa: string | null;
	productCode: string | null;
	invoiceId: string | null;
	invoiceNumber: string | null;
	remainingIdr: number | null;
	licenseUid: string | null;
	licenseCode: string | null;
	waLink: string | null;
	summary: string;
};

function classifyDateBucket(
	targetDate: string,
	today: string
): { bucket: FollowUpQueueBucket; label: string; priority: number } | null {
	if (targetDate < today) {
		return { bucket: 'lewat', label: 'Lewat Jatuh Tempo', priority: 1 };
	}
	if (targetDate <= tambahHari(today, 1)) {
		return { bucket: 'h1', label: targetDate === today ? 'Hari Ini' : 'H-1', priority: 2 };
	}
	if (targetDate <= tambahHari(today, 3)) {
		return { bucket: 'h3', label: 'H-3', priority: 3 };
	}
	if (targetDate <= tambahHari(today, 7)) {
		return { bucket: 'h7', label: 'H-7', priority: 4 };
	}
	if (targetDate <= tambahHari(today, 14)) {
		return { bucket: 'h14', label: 'H-14', priority: 5 };
	}
	return null;
}

export async function ambilAntreanTindakLanjut(
	db: Client,
	today = hariIniWib()
): Promise<FollowUpQueueItem[]> {
	const { waTemplates } = await ambilPengaturanApp(db);
	const h14 = tambahHari(today, 14);
	const items: FollowUpQueueItem[] = [];

	// 1. Tagihan belum lunas / DP yang jatuh tempo <= H-14 atau lewat
	const invRes = await db.execute({
		sql: `SELECT i.id, i.invoice_number, i.client_id, i.amount_idr, i.paid_idr, i.due_date,
		             c.name AS client_name, c.pic_name, c.pic_wa,
		             s.product_code, p.name AS product_name
		      FROM invoices i
		      JOIN clients c ON c.id = i.client_id
		      LEFT JOIN client_subscriptions s ON s.id = i.subscription_id
		      LEFT JOIN products p ON p.code = s.product_code
		      WHERE i.status IN ('belum_bayar', 'sebagian') AND i.due_date <= ?
		      ORDER BY i.due_date ASC`,
		args: [h14]
	});

	for (const r of invRes.rows) {
		const dueDate = String(r.due_date);
		const cls = classifyDateBucket(dueDate, today);
		if (!cls) continue;

		const remainingIdr = Math.max(0, Number(r.amount_idr) - Number(r.paid_idr));
		const clientName = String(r.client_name);
		const picName = r.pic_name ? String(r.pic_name) : null;
		const picWa = r.pic_wa ? String(r.pic_wa) : null;
		const invoiceNumber = String(r.invoice_number);
		const productName = r.product_name ? String(r.product_name) : 'Layanan KOS';
		const tpl =
			cls.bucket === 'lewat'
				? waTemplates.penagihan_lewat
				: waTemplates.pengingat_jatuh_tempo;

		const msg = isiTemplateWa(tpl, {
			pic: picName || clientName,
			instansi: clientName,
			produk: productName,
			jatuh_tempo: dueDate,
			nominal: formatRupiah(remainingIdr),
			kode_lisensi: '-',
			nomor_invoice: invoiceNumber
		});

		items.push({
			kind: 'invoice',
			bucket: cls.bucket,
			bucketLabel: cls.label,
			priority: cls.priority,
			dueDate,
			clientId: String(r.client_id),
			clientName,
			picName,
			picWa,
			productCode: r.product_code ? String(r.product_code) : null,
			invoiceId: String(r.id),
			invoiceNumber,
			remainingIdr,
			licenseUid: null,
			licenseCode: null,
			waLink: buatLinkWa(picWa, msg),
			summary: `Tagihan ${invoiceNumber} (${formatRupiah(remainingIdr)})`
		});
	}

	// 2. Langganan sewa yang akan habis <= 14 hari (atau baru lewat)
	const subRes = await db.execute({
		sql: `SELECT s.client_id, s.product_code, p.name AS product_name,
		             c.name AS client_name, c.pic_name, c.pic_wa,
		             l.uid AS license_uid, l.license_code, l.expires_at
		      FROM client_subscriptions s
		      JOIN clients c ON c.id = s.client_id
		      JOIN products p ON p.code = s.product_code
		      JOIN licenses l ON l.uid = s.active_license_uid
		      WHERE s.status IN ('aktif', 'akan_habis', 'trial')
		        AND l.license_type = 'sewa'
		        AND l.expires_at IS NOT NULL
		        AND l.expires_at <= ?
		      ORDER BY l.expires_at ASC`,
		args: [h14]
	});

	for (const r of subRes.rows) {
		const expiresAt = String(r.expires_at);
		const cls = classifyDateBucket(expiresAt, today);
		if (!cls) continue;

		const clientName = String(r.client_name);
		const picName = r.pic_name ? String(r.pic_name) : null;
		const picWa = r.pic_wa ? String(r.pic_wa) : null;
		const productName = String(r.product_name);
		const licenseCode = String(r.license_code);
		const tpl =
			cls.bucket === 'lewat'
				? waTemplates.penagihan_lewat
				: waTemplates.pengingat_jatuh_tempo;

		const msg = isiTemplateWa(tpl, {
			pic: picName || clientName,
			instansi: clientName,
			produk: productName,
			jatuh_tempo: expiresAt,
			nominal: '-',
			kode_lisensi: licenseCode,
			nomor_invoice: '-'
		});

		items.push({
			kind: 'subscription',
			bucket: cls.bucket,
			bucketLabel: cls.label,
			priority: cls.priority,
			dueDate: expiresAt,
			clientId: String(r.client_id),
			clientName,
			picName,
			picWa,
			productCode: String(r.product_code),
			invoiceId: null,
			invoiceNumber: null,
			remainingIdr: null,
			licenseUid: String(r.license_uid),
			licenseCode,
			waLink: buatLinkWa(picWa, msg),
			summary: `Lisensi sewa ${licenseCode} (${String(r.product_code)}) berakhir ${expiresAt}`
		});
	}

	// 3. Jadwal follow-up hari ini atau terlewat
	const fuRes = await db.execute({
		sql: `SELECT f.client_id, f.next_follow_up_at, f.message,
		             c.name AS client_name, c.pic_name, c.pic_wa
		      FROM follow_up_logs f
		      JOIN clients c ON c.id = f.client_id
		      WHERE f.next_follow_up_at IS NOT NULL
		        AND f.next_follow_up_at <= ?
		        AND f.id = (
		          SELECT f2.id FROM follow_up_logs f2
		          WHERE f2.client_id = f.client_id
		          ORDER BY f2.created_at DESC
		          LIMIT 1
		        )
		      ORDER BY f.next_follow_up_at ASC`,
		args: [today]
	});

	for (const r of fuRes.rows) {
		const clientName = String(r.client_name);
		const picName = r.pic_name ? String(r.pic_name) : null;
		const picWa = r.pic_wa ? String(r.pic_wa) : null;
		const nextDate = String(r.next_follow_up_at);

		items.push({
			kind: 'followup',
			bucket: 'followup_hari_ini',
			bucketLabel: 'Jadwal Follow-Up',
			priority: 6,
			dueDate: nextDate,
			clientId: String(r.client_id),
			clientName,
			picName,
			picWa,
			productCode: null,
			invoiceId: null,
			invoiceNumber: null,
			remainingIdr: null,
			licenseUid: null,
			licenseCode: null,
			waLink: buatLinkWa(picWa, `Halo Bapak/Ibu ${picName || clientName}, menindaklanjuti konfirmasi sebelumnya.`),
			summary: `Jadwal follow-up (${nextDate}): ${String(r.message).slice(0, 60)}`
		});
	}

	items.sort((a, b) => {
		if (a.priority !== b.priority) return a.priority - b.priority;
		return a.dueDate.localeCompare(b.dueDate);
	});

	return items;
}
