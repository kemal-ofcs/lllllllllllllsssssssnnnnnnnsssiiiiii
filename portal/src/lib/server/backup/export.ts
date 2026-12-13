import { strToU8, zipSync } from 'fflate';
import type { Client } from '@libsql/client';
import { hariIniWib } from '../license/format';
import { slugPemegang } from '$lib/utils/detect';

const EXPORT_TABLES = [
	'app_settings',
	'products',
	'license_sequences',
	'clients',
	'client_subscriptions',
	'client_devices',
	'client_websites',
	'licenses',
	'license_presets',
	'invoices',
	'payments',
	'follow_up_logs',
	'heartbeats',
	'audit_logs'
] as const;

export async function buatBackupPenuhZip(db: Client): Promise<{
	zipBytes: Uint8Array;
	fileName: string;
	counts: Record<string, number>;
}> {
	const tables: Record<string, unknown[]> = {};
	const counts: Record<string, number> = {};

	for (const table of EXPORT_TABLES) {
		const res = await db.execute(`SELECT * FROM ${table}`);
		tables[table] = res.rows;
		counts[table] = res.rows.length;
	}

	const exportedAt = new Date().toISOString();
	const jsonPayload = JSON.stringify(
		{
			schemaVersion: 1,
			exportedAt,
			counts,
			tables
		},
		null,
		2
	);

	const zipFiles: Record<string, Uint8Array> = {
		'database-backup.json': strToU8(jsonPayload)
	};

	const licRows = (tables.licenses ?? []) as Array<{
		product_code?: unknown;
		license_code?: unknown;
		holder_name?: unknown;
		license_text?: unknown;
		is_legacy_duplicate?: unknown;
	}>;

	const usedPaths = new Set<string>();
	for (const row of licRows) {
		const prod = String(row.product_code ?? 'unknown');
		const code = String(row.license_code ?? 'LIS');
		const slug = slugPemegang(String(row.holder_name ?? 'lisensi'));
		let path = `licenses/${prod}/${code}_${slug}.lic`;
		if (usedPaths.has(path)) {
			path = `licenses/${prod}/${code}_${slug}-dup.lic`;
		}
		usedPaths.add(path);
		zipFiles[path] = strToU8(`${String(row.license_text ?? '')}\n`);
	}

	const zipBytes = zipSync(zipFiles, { level: 6 });
	const fileName = `kos-lisensi-backup-${hariIniWib()}.zip`;

	return { zipBytes, fileName, counts };
}
