import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';
import { ambilPengaturanApp } from '$lib/server/billing/followup';
import { buatInvoicePdf } from '$lib/server/billing/pdf';

export const GET: RequestHandler = async ({ params, locals }) => {
	if (!locals.session || locals.session.status !== 'active') {
		throw error(401, 'Tidak diizinkan.');
	}

	const db = await getDb();
	const invRes = await db.execute({
		sql: `SELECT i.id, i.invoice_number, i.amount_idr, i.paid_idr, i.status, i.due_date, i.notes, i.created_at,
		             c.name AS client_name, c.pic_name, c.pic_wa, c.city, c.address, c.email,
		             p.name AS product_name
		      FROM invoices i
		      JOIN clients c ON c.id = i.client_id
		      LEFT JOIN client_subscriptions s ON s.id = i.subscription_id
		      LEFT JOIN products p ON p.code = s.product_code
		      WHERE i.id = ?`,
		args: [params.id]
	});

	const inv = invRes.rows[0];
	if (!inv) {
		throw error(404, 'Tagihan tidak ditemukan.');
	}

	const [payRes, settings] = await Promise.all([
		db.execute({
			sql: `SELECT paid_at, method, amount_idr, notes
			      FROM payments
			      WHERE invoice_id = ?
			      ORDER BY paid_at ASC, created_at ASC`,
			args: [params.id]
		}),
		ambilPengaturanApp(db)
	]);

	const pdfBytes = await buatInvoicePdf({
		invoiceNumber: String(inv.invoice_number),
		status: String(inv.status),
		issuedDate: String(inv.created_at).slice(0, 10),
		dueDate: String(inv.due_date),
		amountIdr: Number(inv.amount_idr),
		paidIdr: Number(inv.paid_idr),
		notes: inv.notes ? String(inv.notes) : null,
		productName: inv.product_name ? String(inv.product_name) : null,
		client: {
			name: String(inv.client_name),
			picName: inv.pic_name ? String(inv.pic_name) : null,
			picWa: inv.pic_wa ? String(inv.pic_wa) : null,
			city: inv.city ? String(inv.city) : null,
			address: inv.address ? String(inv.address) : null,
			email: inv.email ? String(inv.email) : null
		},
		billingProfile: settings.billingProfile,
		payments: payRes.rows.map((p) => ({
			paidAt: String(p.paid_at),
			method: String(p.method),
			amountIdr: Number(p.amount_idr),
			notes: p.notes ? String(p.notes) : null
		}))
	});

	const fileName = `${String(inv.invoice_number)}.pdf`;
	return new Response(Buffer.from(pdfBytes), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `attachment; filename="${fileName}"`
		}
	});
};
