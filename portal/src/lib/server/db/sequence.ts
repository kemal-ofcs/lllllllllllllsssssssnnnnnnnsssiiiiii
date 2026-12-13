import type { Client } from '@libsql/client';

/**
 * Mengambil dan menaikkan nomor urut lisensi secara atomik per tahun (`LIS-YYYY-XXXX`).
 */
export async function ambilNomorLisensiBerikutnya(db: Client, terbitDate: string): Promise<string> {
	const year = Number(terbitDate.slice(0, 4));
	if (!Number.isInteger(year) || year < 2000 || year > 2999) {
		throw new Error(`Tahun tanggal terbit tidak sah: ${terbitDate}`);
	}

	const res = await db.execute({
		sql: `INSERT INTO license_sequences (year, last_number)
		      VALUES (?, 1)
		      ON CONFLICT(year) DO UPDATE SET last_number = last_number + 1
		      RETURNING last_number`,
		args: [year]
	});

	const lastNumber = Number(res.rows[0]?.last_number ?? 1);
	return `LIS-${year}-${String(lastNumber).padStart(4, '0')}`;
}

/**
 * Pratinjau nomor urut berikutnya tanpa mengonsumsi nomor di database.
 */
export async function pratinjauNomorBerikutnya(db: Client, year: number): Promise<string> {
	const res = await db.execute({
		sql: `SELECT last_number FROM license_sequences WHERE year = ?`,
		args: [year]
	});
	const current = Number(res.rows[0]?.last_number ?? 0);
	return `LIS-${year}-${String(current + 1).padStart(4, '0')}`;
}
