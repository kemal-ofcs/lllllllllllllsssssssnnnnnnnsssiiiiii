import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createDbClient } from '../db/client';
import { pratinjauNomorBerikutnya } from '../db/sequence';
import { periksaTeksDenganDb } from './decode';
import { hariIniWib, periksaLisensi } from './format';
import { perpanjangLisensi, terbitkanLisensiBaru } from './issue';
import { buatPasanganKunciEd25519, enkripsiKunciPrivat } from './vault';

const TEST_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_PASS = 'passphrase-portal-2026';

async function setupProductDb(dir: string) {
	const db = await createDbClient(`file:${join(dir, 'test.db')}`);
	const { kunciPrivat, publicKey } = buatPasanganKunciEd25519();
	const enc = enkripsiKunciPrivat(kunciPrivat, TEST_PASS, TEST_MASTER_KEY);
	const now = new Date().toISOString();

	await db.execute({
		sql: `INSERT INTO products (code, name, public_key_hex, encrypted_private_key, key_salt, key_iv, key_tag, created_at, updated_at)
		      VALUES ('kos-absensi', 'Manajemen Sekolah', ?, ?, ?, ?, ?, ?, ?)`,
		args: [publicKey, enc.encryptedPrivateKey, enc.keySalt, enc.keyIv, enc.keyTag, now, now]
	});

	return { db, publicKey };
}

describe('penerbitan, perpanjangan, dan dekoder LIS1', () => {
	test('terbit baru, verifikasi balik, passphrase salah tidak menghabiskan nomor, dan perpanjang', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'kos-issue-test-'));
		const { db, publicKey } = await setupProductDb(dir);
		try {
			const year = Number(hariIniWib().slice(0, 4));
			expect(await pratinjauNomorBerikutnya(db, year)).toBe(`LIS-${year}-0001`);

			// Passphrase salah tidak boleh mengonsumsi nomor 0001
			await expect(
				terbitkanLisensiBaru(db, {
					newClient: { name: 'SMK Uji Gagal', picWa: '081234567890' },
					productCode: 'kos-absensi',
					jenis: 'sewa',
					hari: 30,
					perangkat: ['W-1A2B-3C4D-5E6F-7A8B'],
					kunciMobile: false,
					passphrase: 'passphrase-salah-banget',
					masterKey: TEST_MASTER_KEY
				})
			).rejects.toThrow();

			expect(await pratinjauNomorBerikutnya(db, year)).toBe(`LIS-${year}-0001`);

			// Terbitkan lisensi sewa + web
			const issued = await terbitkanLisensiBaru(db, {
				newClient: { name: 'SMK Uji Sukses', picName: 'Pak Budi', picWa: '081234567890' },
				productCode: 'kos-absensi',
				jenis: 'sewa',
				hari: 30,
				perangkat: ['W-1A2B-3C4D-5E6F-7A8B'],
				kunciMobile: false,
				instanceWeb: 'S-4C1D-88AA-02F3-7B19',
				website: ['absensi.smkuji.sch.id'],
				passphrase: TEST_PASS,
				masterKey: TEST_MASTER_KEY
			});

			expect(issued.licenseCode).toBe(`LIS-${year}-0001`);
			expect(issued.waLink).toContain('https://wa.me/6281234567890');
			expect(periksaLisensi(issued.licenseText, publicKey)).toEqual(issued.lisensi);

			// Periksa dengan DB decoder
			const decoded = await periksaTeksDenganDb(db, issued.licenseText);
			expect(decoded.kind).toBe('LIS1');
			if (decoded.kind === 'LIS1') {
				expect(decoded.dbMatch?.uid).toBe(issued.uid);
				expect(decoded.dbMatch?.exactHashMatch).toBe(true);
			}

			// Perpanjang sewa lebih awal (tambah 30 hari + tambah perangkat)
			const renewed = await perpanjangLisensi(db, {
				oldLicenseUid: issued.uid,
				hari: 30,
				tambahPerangkat: ['A-9999-8888-7777-6666'],
				passphrase: TEST_PASS,
				masterKey: TEST_MASTER_KEY
			});

			expect(renewed.licenseCode).toBe(`LIS-${year}-0002`);
			expect(renewed.lisensi.perangkat).toEqual([
				'W-1A2B-3C4D-5E6F-7A8B',
				'A-9999-8888-7777-6666'
			]);
			expect(periksaLisensi(renewed.licenseText, publicKey)).toEqual(renewed.lisensi);
		} finally {
			db.close();
			try {
				rmSync(dir, { recursive: true, force: true });
			} catch {}
		}
	});

	test('menolak perpanjangan arsip nomor ganda legacy', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'kos-dup-test-'));
		const { db } = await setupProductDb(dir);
		try {
			const issued = await terbitkanLisensiBaru(db, {
				newClient: { name: 'Klien Duplikat' },
				productCode: 'kos-absensi',
				jenis: 'beli_putus',
				perangkat: [],
				kunciMobile: false,
				passphrase: TEST_PASS,
				masterKey: TEST_MASTER_KEY
			});
			await db.execute({
				sql: `UPDATE licenses SET is_legacy_duplicate = 1 WHERE uid = ?`,
				args: [issued.uid]
			});

			await expect(
				perpanjangLisensi(db, {
					oldLicenseUid: issued.uid,
					hari: 365,
					passphrase: TEST_PASS,
					masterKey: TEST_MASTER_KEY
				})
			).rejects.toThrow('arsip nomor ganda');
		} finally {
			db.close();
			try {
				rmSync(dir, { recursive: true, force: true });
			} catch {}
		}
	});
});
