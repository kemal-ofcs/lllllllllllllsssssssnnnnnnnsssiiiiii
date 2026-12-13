import { resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { createClient as createHttpClient } from '@libsql/client/http';
import type { Client } from '@libsql/client';
import { getDb } from '../src/lib/server/db/client';
import { ensureSchema } from '../src/lib/server/db/schema';
import { pratinjauNomorBerikutnya } from '../src/lib/server/db/sequence';
import { migrasikanDataLama } from '../src/lib/server/migration/legacy';

function loadDotEnv(): void {
	const envPath = resolve(process.cwd(), '.env');
	if (!existsSync(envPath)) return;
	for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		const eq = trimmed.indexOf('=');
		if (eq <= 0) continue;
		const key = trimmed.slice(0, eq).trim();
		const val = trimmed.slice(eq + 1).trim();
		if (!(key in process.env)) {
			process.env[key] = val;
		}
	}
}

async function main() {
	loadDotEnv();
	const args = process.argv.slice(2);
	let legacyDir = resolve(process.cwd(), '..');
	let importKeys = false;
	const excludeProducts: string[] = [];

	for (let i = 0; i < args.length; i++) {
		if (args[i] === '--from' && args[i + 1]) {
			legacyDir = resolve(args[i + 1]!);
			i++;
		} else if (args[i] === '--import-keys') {
			importKeys = true;
		} else if (args[i] === '--skip' && args[i + 1]) {
			for (const p of args[i + 1]!.split(',')) {
				if (p.trim()) excludeProducts.push(p.trim());
			}
			i++;
		}
	}

	const legacyPassphrase = process.env.LEGACY_KEY_PASSPHRASE;
	const signingPassphrase = process.env.SIGNING_PASSPHRASE ?? legacyPassphrase;

	if (importKeys && (!legacyPassphrase || !signingPassphrase)) {
		throw new Error(
			'Untuk --import-keys, isi env LEGACY_KEY_PASSPHRASE (dan opsional SIGNING_PASSPHRASE).'
		);
	}

	const rawUrl = process.env.TURSO_DATABASE_URL?.trim() || '';
	const isRemote = rawUrl.startsWith('libsql://') || rawUrl.startsWith('https://');
	let db: Client;
	if (isRemote) {
		const httpUrl = rawUrl.replace(/^libsql:\/\//, 'https://');
		console.log(`Menghubungkan ke Turso HTTP (${httpUrl})...`);
		db = createHttpClient({
			url: httpUrl,
			authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined
		});
		console.log('Memastikan skema database siap...');
		await ensureSchema(db);
	} else {
		console.log('Menghubungkan ke SQLite lokal...');
		db = await getDb();
	}

	const report = await migrasikanDataLama({
		legacyDir,
		db,
		importKeys,
		legacyPassphrase,
		signingPassphrase,
		excludeProducts,
		onProgress: (msg) => console.log(msg)
	});

	const next2026 = await pratinjauNomorBerikutnya(db, 2026);
	try {
		db.close();
	} catch {
		// abaikan
	}
	console.log('\nMigrasi data lama selesai:');
	console.log(`  Sumber direktori     : ${legacyDir}`);
	if (excludeProducts.length > 0) {
		console.log(`  Produk dilewati      : ${excludeProducts.join(', ')}`);
	}
	console.log(`  Produk diproses      : ${report.productsProcessed}`);
	console.log(`  Kunci diimpor        : ${report.keysImported}`);
	console.log(`  Klien/Instansi       : ${report.clientsCreatedOrMatched}`);
	console.log(`  Langganan diperbarui : ${report.subscriptionsUpdated}`);
	console.log(`  Lisensi baru masuk   : ${report.licensesImported}`);
	console.log(`  Lisensi dilewati     : ${report.licensesSkippedExisting}`);
	console.log(`  ID ganda historis    : ${report.duplicateIdsMarked.join(', ') || '-'}`);
	console.log(`  Nomor urut berikutnya: ${next2026}`);
	process.exit(0);
}

main().catch((err) => {
	console.error('Gagal migrasi:', err instanceof Error ? err.message : err);
	process.exit(1);
});
