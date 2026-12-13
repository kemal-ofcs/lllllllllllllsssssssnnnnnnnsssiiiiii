import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createDbClient } from '../db/client';
import { ambilNomorLisensiBerikutnya, pratinjauNomorBerikutnya } from '../db/sequence';
import { migrasikanDataLama } from './legacy';

describe('migrasi data lama c:\\dev\\lisensi', () => {
	test('mengimpor 3 produk, 42 lisensi, menandai 3 duplikat, dan idempoten', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'kos-migrate-test-'));
		const db = await createDbClient(`file:${join(dir, 'test.db')}`);
		try {
			const legacyDir = resolve(import.meta.dirname, '../../../../..');

			const first = await migrasikanDataLama({ legacyDir, db });
			expect(first.productsProcessed).toBe(3);
			expect(first.licensesImported).toBe(42);
			expect(first.licensesSkippedExisting).toBe(0);
			expect(first.duplicateIdsMarked).toEqual([
				'LIS-2026-0021',
				'LIS-2026-0024',
				'LIS-2026-0029'
			]);
			expect(first.sequencesByYear[2026]).toBe(39);

			// Cek sequence berikutnya adalah LIS-2026-0040
			expect(await pratinjauNomorBerikutnya(db, 2026)).toBe('LIS-2026-0040');
			expect(await ambilNomorLisensiBerikutnya(db, '2026-12-13')).toBe('LIS-2026-0040');

			// Cek idempotensi saat dijalankan ulang
			const second = await migrasikanDataLama({ legacyDir, db });
			expect(second.licensesImported).toBe(0);
			expect(second.licensesSkippedExisting).toBe(42);
		} finally {
			db.close();
			try {
				rmSync(dir, { recursive: true, force: true });
			} catch {}
		}
	});
});
