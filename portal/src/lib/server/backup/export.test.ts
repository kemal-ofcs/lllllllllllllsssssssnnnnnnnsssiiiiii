import { strFromU8, unzipSync } from 'fflate';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createDbClient } from '../db/client';
import { terbitkanLisensiBaru } from '../license/issue';
import { buatPasanganKunciEd25519, enkripsiKunciPrivat } from '../license/vault';
import { buatBackupPenuhZip } from './export';

const TEST_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_PASS = 'passphrase-backup-2026';

describe('backup penuh ZIP', () => {
	test('mengekspor database-backup.json dan semua berkas .lic tanpa membocorkan sesi/password', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'kos-backup-test-'));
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

			await terbitkanLisensiBaru(db, {
				newClient: { name: 'Sekolah Backup' },
				productCode: 'kos-absensi',
				jenis: 'sewa',
				hari: 30,
				perangkat: [],
				kunciMobile: false,
				passphrase: TEST_PASS,
				masterKey: TEST_MASTER_KEY
			});

			const backup = await buatBackupPenuhZip(db);
			const entries = unzipSync(backup.zipBytes);
			const names = Object.keys(entries);

			expect(names).toContain('database-backup.json');
			expect(names.some((n) => n.startsWith('licenses/kos-absensi/') && n.endsWith('.lic'))).toBe(true);

			const parsed = JSON.parse(strFromU8(entries['database-backup.json']!)) as {
				tables: Record<string, unknown[]>;
			};
			expect(parsed.tables.users).toBeUndefined();
			expect(parsed.tables.sessions).toBeUndefined();
			expect(parsed.tables.licenses).toHaveLength(1);
		} finally {
			db.close();
			try {
				rmSync(dir, { recursive: true, force: true });
			} catch {}
		}
	});
});
