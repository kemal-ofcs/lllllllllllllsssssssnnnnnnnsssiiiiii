import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createDbClient } from '../db/client';
import { terbitkanLisensiBaru, UnpaidBeliPutusError } from '../license/issue';
import { buatPasanganKunciEd25519, enkripsiKunciPrivat } from '../license/vault';
import {
	buatTagihan,
	catatPembayaran,
	hapusPembayaran
} from './invoices';
import { buatInvoicePdf } from './pdf';

const TEST_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_PASS = 'passphrase-billing-2026';

describe('tagihan, pembayaran cicilan, PDF, dan guardrail beli_putus', () => {
	test('lifecycle tagihan: DP -> sebagian -> lunas -> hapus payment, serta PDF', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'kos-inv-test-'));
		const db = await createDbClient(`file:${join(dir, 'test.db')}`);
		try {
			const clientId = crypto.randomUUID();
			const now = new Date().toISOString();
			await db.execute({
				sql: `INSERT INTO clients (id, name, normalized_name, category, pic_name, pic_wa, created_at, updated_at)
				      VALUES (?, 'SMK Tagihan Uji', 'smk tagihan uji', 'Sekolah', 'Ibu Sari', '6281234567890', ?, ?)`,
				args: [clientId, now, now]
			});

			const inv = await buatTagihan(db, {
				clientId,
				amountIdr: 1_500_000,
				dueDate: '2026-12-20',
				notes: 'Lisensi tahunan'
			});
			expect(inv.invoiceNumber).toMatch(/^INV-\d{6}-0001$/);

			// DP 500rb -> status sebagian
			const p1 = await catatPembayaran(db, {
				invoiceId: inv.id,
				amountIdr: 500_000,
				method: 'Transfer Bank',
				paidAt: '2026-12-13'
			});
			expect(p1.paidIdr).toBe(500_000);
			expect(p1.status).toBe('sebagian');

			// Pelunasan 1jt -> status lunas
			const p2 = await catatPembayaran(db, {
				invoiceId: inv.id,
				amountIdr: 1_000_000,
				method: 'QRIS',
				paidAt: '2026-12-14'
			});
			expect(p2.paidIdr).toBe(1_500_000);
			expect(p2.status).toBe('lunas');

			// Generate PDF
			const pdfBytes = await buatInvoicePdf({
				invoiceNumber: inv.invoiceNumber,
				status: 'lunas',
				issuedDate: '2026-12-13',
				dueDate: '2026-12-20',
				amountIdr: 1_500_000,
				paidIdr: 1_500_000,
				notes: 'Lisensi tahunan',
				productName: 'Manajemen Sekolah',
				client: {
					name: 'SMK Tagihan Uji',
					picName: 'Ibu Sari',
					picWa: '6281234567890',
					city: 'Bandung',
					address: null,
					email: null
				},
				billingProfile: {
					companyName: 'Kemal Office Studio',
					tagline: 'Solusi Sekolah',
					phone: '08123456789',
					email: 'admin@kos.id',
					bankInfo: 'BCA 1234567890 a.n. Kemal',
					footerNote: 'Terima kasih'
				},
				payments: [
					{ paidAt: '2026-12-13', method: 'Transfer Bank', amountIdr: 500_000, notes: 'DP' },
					{ paidAt: '2026-12-14', method: 'QRIS', amountIdr: 1_000_000, notes: 'Pelunasan' }
				]
			});
			expect(Buffer.from(pdfBytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');

			// Hapus payment kedua -> kembali sebagian
			const afterDel = await hapusPembayaran(db, p2.paymentId);
			expect(afterDel.paidIdr).toBe(500_000);
			expect(afterDel.status).toBe('sebagian');
		} finally {
			db.close();
			try {
				rmSync(dir, { recursive: true, force: true });
			} catch {}
		}
	});

	test('guardrail beli_putus menolak saat ada tagihan belum lunas kecuali override dengan alasan', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'kos-guardrail-test-'));
		const db = await createDbClient(`file:${join(dir, 'test.db')}`);
		try {
			const { kunciPrivat, publicKey } = buatPasanganKunciEd25519();
			const enc = enkripsiKunciPrivat(kunciPrivat, TEST_PASS, TEST_MASTER_KEY);
			const now = new Date().toISOString();
			await db.execute({
				sql: `INSERT INTO products (code, name, public_key_hex, encrypted_private_key, key_salt, key_iv, key_tag, created_at, updated_at)
				      VALUES ('kos-absensi', 'Manajemen Sekolah', ?, ?, ?, ?, ?, ?, ?)`,
				args: [publicKey, enc.encryptedPrivateKey, enc.keySalt, enc.keyIv, enc.keyTag, now, now]
			});

			const clientId = crypto.randomUUID();
			await db.execute({
				sql: `INSERT INTO clients (id, name, normalized_name, category, created_at, updated_at)
				      VALUES (?, 'Klien Nunggak', 'klien nunggak', 'Sekolah', ?, ?)`,
				args: [clientId, now, now]
			});

			await buatTagihan(db, {
				clientId,
				amountIdr: 2_000_000,
				dueDate: '2026-12-20'
			});

			await expect(
				terbitkanLisensiBaru(db, {
					clientId,
					productCode: 'kos-absensi',
					jenis: 'beli_putus',
					perangkat: [],
					kunciMobile: false,
					passphrase: TEST_PASS,
					masterKey: TEST_MASTER_KEY
				})
			).rejects.toBeInstanceOf(UnpaidBeliPutusError);

			// Dengan override + alasan -> berhasil dan tercatat di audit_logs
			const issued = await terbitkanLisensiBaru(db, {
				clientId,
				productCode: 'kos-absensi',
				jenis: 'beli_putus',
				perangkat: [],
				kunciMobile: false,
				allowUnpaidBeliPutusOverride: true,
				overrideReason: 'PO sekolah sudah disetujui bendahara',
				passphrase: TEST_PASS,
				masterKey: TEST_MASTER_KEY
			});
			expect(issued.licenseCode).toMatch(/^LIS-/);

			const audit = await db.execute(
				`SELECT action FROM audit_logs WHERE action = 'beli_putus_unpaid_override'`
			);
			expect(audit.rows).toHaveLength(1);
		} finally {
			db.close();
			try {
				rmSync(dir, { recursive: true, force: true });
			} catch {}
		}
	});
});
