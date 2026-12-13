import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { ambilPengaturanApp, catatFollowUp } from '$lib/server/billing/followup';
import {
	batalkanTagihan,
	catatPembayaran,
	hapusPembayaran
} from '$lib/server/billing/invoices';
import { hariIniWib } from '$lib/server/license/format';
import { buatLinkWa, formatRupiah, isiTemplateWa } from '$lib/utils/detect';

export const load: PageServerLoad = async ({ params }) => {
	const db = await getDb();
	const invRes = await db.execute({
		sql: `SELECT i.id, i.invoice_number, i.client_id, i.subscription_id, i.amount_idr,
		             i.paid_idr, i.status, i.due_date, i.notes, i.created_at,
		             c.name AS client_name, c.pic_name, c.pic_wa,
		             s.product_code, p.name AS product_name
		      FROM invoices i
		      JOIN clients c ON c.id = i.client_id
		      LEFT JOIN client_subscriptions s ON s.id = i.subscription_id
		      LEFT JOIN products p ON p.code = s.product_code
		      WHERE i.id = ?`,
		args: [params.id]
	});
	const inv = invRes.rows[0];
	if (!inv) throw error(404, 'Tagihan tidak ditemukan.');

	const [payRes, fuRes, settings] = await Promise.all([
		db.execute({
			sql: `SELECT id, amount_idr, method, paid_at, proof_url, notes, created_at
			      FROM payments WHERE invoice_id = ? ORDER BY paid_at DESC, created_at DESC`,
			args: [params.id]
		}),
		db.execute({
			sql: `SELECT id, channel, template_key, message, promised_pay_date, next_follow_up_at, created_at
			      FROM follow_up_logs WHERE client_id = ? ORDER BY created_at DESC LIMIT 10`,
			args: [String(inv.client_id)]
		}),
		ambilPengaturanApp(db)
	]);

	const amountIdr = Number(inv.amount_idr);
	const paidIdr = Number(inv.paid_idr);
	const remainingIdr = Math.max(0, amountIdr - paidIdr);
	const clientName = String(inv.client_name);
	const picName = inv.pic_name ? String(inv.pic_name) : null;
	const picWa = inv.pic_wa ? String(inv.pic_wa) : null;
	const productName = inv.product_name ? String(inv.product_name) : 'Layanan KOS';
	const invoiceNumber = String(inv.invoice_number);
	const dueDate = String(inv.due_date);

	const vars = {
		pic: picName || clientName,
		instansi: clientName,
		produk: productName,
		jatuh_tempo: dueDate,
		nominal: formatRupiah(remainingIdr > 0 ? remainingIdr : amountIdr),
		kode_lisensi: '-',
		nomor_invoice: invoiceNumber
	};

	const waOptions = [
		{
			key: 'pengingat_jatuh_tempo',
			label: 'Pengingat Jatuh Tempo',
			message: isiTemplateWa(settings.waTemplates.pengingat_jatuh_tempo, vars),
			link: buatLinkWa(picWa, isiTemplateWa(settings.waTemplates.pengingat_jatuh_tempo, vars))
		},
		{
			key: 'penagihan_lewat',
			label: 'Penagihan Lewat Jatuh Tempo',
			message: isiTemplateWa(settings.waTemplates.penagihan_lewat, vars),
			link: buatLinkWa(picWa, isiTemplateWa(settings.waTemplates.penagihan_lewat, vars))
		},
		{
			key: 'konfirmasi_lunas',
			label: 'Konfirmasi Pembayaran Lunas',
			message: isiTemplateWa(settings.waTemplates.konfirmasi_lunas, vars),
			link: buatLinkWa(picWa, isiTemplateWa(settings.waTemplates.konfirmasi_lunas, vars))
		}
	];

	return {
		today: hariIniWib(),
		invoice: {
			id: String(inv.id),
			invoiceNumber,
			clientId: String(inv.client_id),
			subscriptionId: inv.subscription_id ? String(inv.subscription_id) : null,
			clientName,
			picName,
			picWa,
			productName,
			amountIdr,
			paidIdr,
			remainingIdr,
			status: String(inv.status),
			dueDate,
			notes: inv.notes ? String(inv.notes) : null
		},
		payments: payRes.rows.map((p) => ({
			id: String(p.id),
			amountIdr: Number(p.amount_idr),
			method: String(p.method),
			paidAt: String(p.paid_at),
			proofUrl: p.proof_url ? String(p.proof_url) : null,
			notes: p.notes ? String(p.notes) : null
		})),
		followUps: fuRes.rows.map((f) => ({
			id: String(f.id),
			channel: String(f.channel),
			message: String(f.message),
			promisedPayDate: f.promised_pay_date ? String(f.promised_pay_date) : null,
			nextFollowUpAt: f.next_follow_up_at ? String(f.next_follow_up_at) : null,
			createdAt: String(f.created_at)
		})),
		waOptions
	};
};

export const actions: Actions = {
	recordPayment: async ({ request, params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const amountIdr = Number(form.get('amountIdr') ?? '0');
		const method = String(form.get('method') ?? 'Transfer Bank').trim();
		const paidAt = String(form.get('paidAt') ?? '').trim();
		const proofUrl = String(form.get('proofUrl') ?? '').trim() || null;
		const notes = String(form.get('notes') ?? '').trim() || null;

		const db = await getDb();
		try {
			await catatPembayaran(db, {
				invoiceId: params.id,
				amountIdr,
				method,
				paidAt,
				proofUrl,
				notes,
				userId: locals.user.id,
				ipAddress: locals.clientIp
			});
			return { message: 'Pembayaran berhasil dicatat.' };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Gagal mencatat pembayaran.'
			});
		}
	},

	deletePayment: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const paymentId = String(form.get('paymentId') ?? '');
		const db = await getDb();
		await hapusPembayaran(db, paymentId, {
			userId: locals.user.id,
			ipAddress: locals.clientIp
		});
		return { message: 'Entri pembayaran dihapus dan status tagihan dihitung ulang.' };
	},

	cancelInvoice: async ({ params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const db = await getDb();
		await batalkanTagihan(db, params.id, {
			userId: locals.user.id,
			ipAddress: locals.clientIp
		});
		return { message: 'Tagihan dibatalkan.' };
	},

	logFollowUp: async ({ request, params, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const db = await getDb();
		const invRes = await db.execute({
			sql: `SELECT client_id, subscription_id FROM invoices WHERE id = ?`,
			args: [params.id]
		});
		const inv = invRes.rows[0];
		if (!inv) return fail(404, { error: 'Tagihan tidak ditemukan.' });

		const form = await request.formData();
		const message = String(form.get('message') ?? '').trim();
		const templateKey = String(form.get('templateKey') ?? '').trim() || null;
		const promisedPayDate = String(form.get('promisedPayDate') ?? '').trim() || null;
		const nextFollowUpAt = String(form.get('nextFollowUpAt') ?? '').trim() || null;

		try {
			await catatFollowUp(db, {
				clientId: String(inv.client_id),
				subscriptionId: inv.subscription_id ? String(inv.subscription_id) : null,
				channel: 'whatsapp',
				templateKey,
				message,
				promisedPayDate,
				nextFollowUpAt,
				userId: locals.user.id,
				ipAddress: locals.clientIp
			});
			return { message: 'Log follow-up WA tersimpan.' };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Gagal menyimpan log follow-up.'
			});
		}
	}
};
