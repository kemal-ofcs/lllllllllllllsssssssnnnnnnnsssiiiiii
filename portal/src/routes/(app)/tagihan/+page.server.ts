import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { ambilPengaturanApp } from '$lib/server/billing/followup';
import { buatTagihan } from '$lib/server/billing/invoices';
import { hariIniWib, tambahHari } from '$lib/server/license/format';
import { buatLinkWa, formatRupiah, isiTemplateWa } from '$lib/utils/detect';

export const load: PageServerLoad = async ({ url }) => {
	const db = await getDb();
	const q = (url.searchParams.get('q') ?? '').trim();
	const status = (url.searchParams.get('status') ?? '').trim();
	const today = hariIniWib();

	const conditions: string[] = [];
	const args: (string | number)[] = [];

	if (q) {
		const like = `%${q}%`;
		conditions.push(`(i.invoice_number LIKE ? OR c.name LIKE ?)`);
		args.push(like, like);
	}
	if (status) {
		conditions.push(`i.status = ?`);
		args.push(status);
	}

	const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

	const [invRes, summaryRes, clientsRes, subsRes, settings] = await Promise.all([
		db.execute({
			sql: `SELECT i.id, i.invoice_number, i.client_id, i.subscription_id, i.amount_idr,
			             i.paid_idr, i.status, i.due_date, i.notes, i.created_at,
			             c.name AS client_name, c.pic_name, c.pic_wa,
			             p.name AS product_name
			      FROM invoices i
			      JOIN clients c ON c.id = i.client_id
			      LEFT JOIN client_subscriptions s ON s.id = i.subscription_id
			      LEFT JOIN products p ON p.code = s.product_code
			      ${whereClause}
			      ORDER BY i.due_date ASC, i.created_at DESC
			      LIMIT 100`,
			args
		}),
		db.execute(
			`SELECT
			   COALESCE(SUM(CASE WHEN status IN ('belum_bayar', 'sebagian') THEN amount_idr - paid_idr ELSE 0 END), 0) AS unpaid_total,
			   COALESCE(SUM(CASE WHEN status IN ('belum_bayar', 'sebagian') THEN 1 ELSE 0 END), 0) AS unpaid_count,
			   COALESCE(SUM(CASE WHEN status = 'lunas' THEN paid_idr ELSE 0 END), 0) AS paid_total
			 FROM invoices`
		),
		db.execute(`SELECT id, name FROM clients ORDER BY name ASC`),
		db.execute(
			`SELECT s.id, s.client_id, s.product_code, p.name AS product_name
			 FROM client_subscriptions s
			 JOIN products p ON p.code = s.product_code
			 ORDER BY s.product_code ASC`
		),
		ambilPengaturanApp(db)
	]);

	return {
		filters: { q, status },
		today,
		defaultDueDate: tambahHari(today, 7),
		summary: {
			unpaidTotal: Number(summaryRes.rows[0]?.unpaid_total ?? 0),
			unpaidCount: Number(summaryRes.rows[0]?.unpaid_count ?? 0),
			paidTotal: Number(summaryRes.rows[0]?.paid_total ?? 0)
		},
		clients: clientsRes.rows.map((r) => ({ id: String(r.id), name: String(r.name) })),
		subscriptions: subsRes.rows.map((r) => ({
			id: String(r.id),
			clientId: String(r.client_id),
			productCode: String(r.product_code),
			productName: String(r.product_name)
		})),
		invoices: invRes.rows.map((r) => {
			const amountIdr = Number(r.amount_idr);
			const paidIdr = Number(r.paid_idr);
			const remainingIdr = Math.max(0, amountIdr - paidIdr);
			const dueDate = String(r.due_date);
			const clientName = String(r.client_name);
			const picName = r.pic_name ? String(r.pic_name) : null;
			const picWa = r.pic_wa ? String(r.pic_wa) : null;
			const invNum = String(r.invoice_number);
			const invStatus = String(r.status);
			const tpl =
				dueDate < today
					? settings.waTemplates.penagihan_lewat
					: settings.waTemplates.pengingat_jatuh_tempo;
			const msg = isiTemplateWa(tpl, {
				pic: picName || clientName,
				instansi: clientName,
				produk: r.product_name ? String(r.product_name) : 'Layanan KOS',
				jatuh_tempo: dueDate,
				nominal: formatRupiah(remainingIdr),
				kode_lisensi: '-',
				nomor_invoice: invNum
			});

			return {
				id: String(r.id),
				invoiceNumber: invNum,
				clientId: String(r.client_id),
				clientName,
				amountIdr,
				paidIdr,
				remainingIdr,
				status: invStatus,
				dueDate,
				isOverdue: (invStatus === 'belum_bayar' || invStatus === 'sebagian') && dueDate < today,
				waLink:
					invStatus === 'belum_bayar' || invStatus === 'sebagian'
						? buatLinkWa(picWa, msg)
						: null
			};
		})
	};
};

export const actions: Actions = {
	createInvoice: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });
		const form = await request.formData();
		const clientId = String(form.get('clientId') ?? '').trim();
		const subscriptionId = String(form.get('subscriptionId') ?? '').trim() || null;
		const amountIdr = Number(form.get('amountIdr') ?? '0');
		const dueDate = String(form.get('dueDate') ?? '').trim();
		const notes = String(form.get('notes') ?? '').trim() || null;

		const db = await getDb();
		try {
			const created = await buatTagihan(db, {
				clientId,
				subscriptionId,
				amountIdr,
				dueDate,
				notes,
				userId: locals.user.id,
				ipAddress: locals.clientIp
			});
			throw redirect(303, `/tagihan/${created.id}`);
		} catch (err) {
			if (err && typeof err === 'object' && 'status' in err && 'location' in err) throw err;
			return fail(400, {
				error: err instanceof Error ? err.message : 'Gagal membuat tagihan.'
			});
		}
	}
};
