import crypto from 'node:crypto';
import type { Client } from '@libsql/client';
import { catatAudit } from '../auth/audit';
import { hariIniWib, tanggalSah } from '../license/format';

export type InvoiceStatus = 'belum_bayar' | 'sebagian' | 'lunas' | 'batal';

export async function ambilNomorInvoiceBerikutnya(
	db: Client,
	issuedDate = hariIniWib()
): Promise<string> {
	const ym = issuedDate.slice(0, 7).replace('-', '');
	const prefix = `INV-${ym}-`;
	const res = await db.execute({
		sql: `SELECT invoice_number FROM invoices WHERE invoice_number LIKE ?`,
		args: [`${prefix}%`]
	});

	let maxNum = 0;
	for (const row of res.rows) {
		const numStr = String(row.invoice_number).slice(prefix.length);
		const num = Number(numStr);
		if (Number.isInteger(num) && num > maxNum) {
			maxNum = num;
		}
	}

	return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

export async function buatTagihan(
	db: Client,
	input: {
		clientId: string;
		subscriptionId?: string | null;
		amountIdr: number;
		dueDate: string;
		notes?: string | null;
		userId?: string | null;
		ipAddress?: string | null;
	}
): Promise<{ id: string; invoiceNumber: string }> {
	const amount = Math.round(input.amountIdr);
	if (!Number.isInteger(amount) || amount <= 0) {
		throw new Error('Nominal tagihan harus bilangan bulat lebih dari 0.');
	}
	if (!tanggalSah(input.dueDate)) {
		throw new Error('Tanggal jatuh tempo tidak sah.');
	}

	const cRes = await db.execute({
		sql: `SELECT id FROM clients WHERE id = ?`,
		args: [input.clientId]
	});
	if (!cRes.rows[0]) {
		throw new Error('Instansi klien tidak ditemukan.');
	}

	const id = crypto.randomUUID();
	const invoiceNumber = await ambilNomorInvoiceBerikutnya(db);
	const now = new Date().toISOString();

	await db.execute({
		sql: `INSERT INTO invoices
		      (id, invoice_number, client_id, subscription_id, amount_idr, paid_idr, status, due_date, notes, created_at, updated_at)
		      VALUES (?, ?, ?, ?, ?, 0, 'belum_bayar', ?, ?, ?, ?)`,
		args: [
			id,
			invoiceNumber,
			input.clientId,
			input.subscriptionId ?? null,
			amount,
			input.dueDate,
			input.notes?.trim() || null,
			now,
			now
		]
	});

	await catatAudit(db, {
		userId: input.userId ?? null,
		action: 'invoice_created',
		targetType: 'invoice',
		targetId: invoiceNumber,
		detail: { clientId: input.clientId, amountIdr: amount, dueDate: input.dueDate },
		ipAddress: input.ipAddress ?? null
	});

	return { id, invoiceNumber };
}

async function sinkronkanStatusInvoice(db: Client, invoiceId: string): Promise<{
	paidIdr: number;
	status: InvoiceStatus;
}> {
	const invRes = await db.execute({
		sql: `SELECT amount_idr, status FROM invoices WHERE id = ?`,
		args: [invoiceId]
	});
	const inv = invRes.rows[0];
	if (!inv) throw new Error('Tagihan tidak ditemukan.');

	const sumRes = await db.execute({
		sql: `SELECT COALESCE(SUM(amount_idr), 0) AS total_paid FROM payments WHERE invoice_id = ?`,
		args: [invoiceId]
	});
	const paidIdr = Number(sumRes.rows[0]?.total_paid ?? 0);
	const amountIdr = Number(inv.amount_idr);
	const currentStatus = String(inv.status) as InvoiceStatus;

	let nextStatus: InvoiceStatus = currentStatus;
	if (currentStatus !== 'batal') {
		if (paidIdr >= amountIdr) {
			nextStatus = 'lunas';
		} else if (paidIdr > 0) {
			nextStatus = 'sebagian';
		} else {
			nextStatus = 'belum_bayar';
		}
	}

	await db.execute({
		sql: `UPDATE invoices SET paid_idr = ?, status = ?, updated_at = ? WHERE id = ?`,
		args: [paidIdr, nextStatus, new Date().toISOString(), invoiceId]
	});

	return { paidIdr, status: nextStatus };
}

export async function catatPembayaran(
	db: Client,
	input: {
		invoiceId: string;
		amountIdr: number;
		method: string;
		paidAt: string;
		proofUrl?: string | null;
		notes?: string | null;
		userId?: string | null;
		ipAddress?: string | null;
	}
): Promise<{ paymentId: string; paidIdr: number; status: InvoiceStatus }> {
	const amount = Math.round(input.amountIdr);
	if (!Number.isInteger(amount) || amount <= 0) {
		throw new Error('Nominal pembayaran harus lebih dari 0.');
	}
	if (!tanggalSah(input.paidAt)) {
		throw new Error('Tanggal pembayaran tidak sah.');
	}

	const invRes = await db.execute({
		sql: `SELECT invoice_number, status FROM invoices WHERE id = ?`,
		args: [input.invoiceId]
	});
	const inv = invRes.rows[0];
	if (!inv) throw new Error('Tagihan tidak ditemukan.');
	if (String(inv.status) === 'batal') {
		throw new Error('Tagihan yang sudah dibatalkan tidak dapat menerima pembayaran.');
	}

	const paymentId = crypto.randomUUID();
	const now = new Date().toISOString();
	await db.execute({
		sql: `INSERT INTO payments (id, invoice_id, amount_idr, method, paid_at, proof_url, notes, created_at)
		      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		args: [
			paymentId,
			input.invoiceId,
			amount,
			input.method.trim() || 'Transfer Bank',
			input.paidAt,
			input.proofUrl?.trim() || null,
			input.notes?.trim() || null,
			now
		]
	});

	const updated = await sinkronkanStatusInvoice(db, input.invoiceId);

	await catatAudit(db, {
		userId: input.userId ?? null,
		action: 'payment_recorded',
		targetType: 'invoice',
		targetId: String(inv.invoice_number),
		detail: { paymentId, amountIdr: amount, status: updated.status },
		ipAddress: input.ipAddress ?? null
	});

	return { paymentId, ...updated };
}

export async function hapusPembayaran(
	db: Client,
	paymentId: string,
	meta?: { userId?: string | null; ipAddress?: string | null }
): Promise<{ invoiceId: string; paidIdr: number; status: InvoiceStatus }> {
	const pRes = await db.execute({
		sql: `SELECT invoice_id, amount_idr FROM payments WHERE id = ?`,
		args: [paymentId]
	});
	const row = pRes.rows[0];
	if (!row) throw new Error('Entri pembayaran tidak ditemukan.');

	const invoiceId = String(row.invoice_id);
	await db.execute({ sql: `DELETE FROM payments WHERE id = ?`, args: [paymentId] });
	const updated = await sinkronkanStatusInvoice(db, invoiceId);

	await catatAudit(db, {
		userId: meta?.userId ?? null,
		action: 'payment_deleted',
		targetType: 'payment',
		targetId: paymentId,
		detail: { invoiceId, deletedAmountIdr: Number(row.amount_idr), newStatus: updated.status },
		ipAddress: meta?.ipAddress ?? null
	});

	return { invoiceId, ...updated };
}

export async function batalkanTagihan(
	db: Client,
	invoiceId: string,
	meta?: { userId?: string | null; ipAddress?: string | null }
): Promise<void> {
	const invRes = await db.execute({
		sql: `SELECT invoice_number FROM invoices WHERE id = ?`,
		args: [invoiceId]
	});
	const inv = invRes.rows[0];
	if (!inv) throw new Error('Tagihan tidak ditemukan.');

	await db.execute({
		sql: `UPDATE invoices SET status = 'batal', updated_at = ? WHERE id = ?`,
		args: [new Date().toISOString(), invoiceId]
	});

	await catatAudit(db, {
		userId: meta?.userId ?? null,
		action: 'invoice_cancelled',
		targetType: 'invoice',
		targetId: String(inv.invoice_number),
		ipAddress: meta?.ipAddress ?? null
	});
}

export async function cekTagihanBelumLunasKlien(
	db: Client,
	clientId: string
): Promise<{
	count: number;
	totalRemainingIdr: number;
	invoices: Array<{
		id: string;
		invoiceNumber: string;
		amountIdr: number;
		paidIdr: number;
		remainingIdr: number;
		status: string;
		dueDate: string;
	}>;
}> {
	const res = await db.execute({
		sql: `SELECT id, invoice_number, amount_idr, paid_idr, status, due_date
		      FROM invoices
		      WHERE client_id = ? AND status IN ('belum_bayar', 'sebagian')
		      ORDER BY due_date ASC`,
		args: [clientId]
	});

	const invoices = res.rows.map((r) => {
		const amountIdr = Number(r.amount_idr);
		const paidIdr = Number(r.paid_idr);
		return {
			id: String(r.id),
			invoiceNumber: String(r.invoice_number),
			amountIdr,
			paidIdr,
			remainingIdr: Math.max(0, amountIdr - paidIdr),
			status: String(r.status),
			dueDate: String(r.due_date)
		};
	});

	return {
		count: invoices.length,
		totalRemainingIdr: invoices.reduce((acc, i) => acc + i.remainingIdr, 0),
		invoices
	};
}
