import { unzipSync, strFromU8 } from 'fflate';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createDbClient } from '../db/client';
import { eksekusiBulkDanZip, parseBulkCsv, validasiBarisMassal } from './bulk';
import { periksaLisensi } from './format';
import { buatPasanganKunciEd25519, enkripsiKunciPrivat } from './vault';

const TEST_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_PASS = 'passphrase-bulk-2026';

describe('penerbitan massal (bulk generate) + ZIP', () => {
	test('parseBulkCsv dan validasiBarisMassal mendeteksi baris invalid', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'kos-bulk-val-'));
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

			const csv = [
				'nama_instansi,pic,no_wa,produk,jenis,hari,kode_perangkat,instance_web,website,kunci_mobile',
				'SMK Valid,Ani,081234567890,kos-absensi,sewa,30,W-1A2B-3C4D-5E6F-7A8B,,,false',
				',Budi,0812,kos-tidak-ada,sewa,30,KODE-SALAH,,192.168.1.1,false'
			].join('\n');

			const rows = parseBulkCsv(csv);
			expect(rows).toHaveLength(2);

			const preview = await validasiBarisMassal(db, rows);
			expect(preview.allValid).toBe(false);
			expect(preview.validCount).toBe(1);
			expect(preview.invalidCount).toBe(1);
			expect(preview.results[1]!.errors.length).toBeGreaterThanOrEqual(3);
		} finally {
			db.close();
			try {
				rmSync(dir, { recursive: true, force: true });
			} catch {}
		}
	});

	test('menerbitkan 25 lisensi sekaligus menjadi 1 arsip ZIP valid', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'kos-bulk-25-'));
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

			const rows = Array.from({ length: 25 }, (_, i) => ({
				nama_instansi: `Sekolah Uji Massal ${i + 1}`,
				pic: `PIC ${i + 1}`,
				no_wa: `0812345600${String(i + 1).padStart(2, '0')}`,
				produk: 'kos-absensi',
				jenis: 'sewa' as const,
				hari: 365,
				kode_perangkat: 'W-1A2B-3C4D-5E6F-7A8B',
				kunci_mobile: false
			}));

			const result = await eksekusiBulkDanZip(db, {
				rows,
				passphrase: TEST_PASS,
				masterKey: TEST_MASTER_KEY
			});

			expect(result.items).toHaveLength(25);
			const entries = unzipSync(result.zipBytes);
			const fileNames = Object.keys(entries);
			expect(fileNames).toContain('rekap-pengiriman.csv');
			expect(fileNames.filter((f) => f.endsWith('.lic'))).toHaveLength(25);

			for (const item of result.items) {
				const rawLic = strFromU8(entries[item.fileName]!);
				const verified = periksaLisensi(rawLic, publicKey);
				expect(verified.id).toBe(item.licenseCode);
			}

			const rekapCsv = strFromU8(entries['rekap-pengiriman.csv']!);
			expect(rekapCsv.trim().split('\n')).toHaveLength(26);
			expect(rekapCsv).toContain('https://wa.me/6281234560001');
		} finally {
			db.close();
			try {
				rmSync(dir, { recursive: true, force: true });
			} catch {}
		}
	});
});
