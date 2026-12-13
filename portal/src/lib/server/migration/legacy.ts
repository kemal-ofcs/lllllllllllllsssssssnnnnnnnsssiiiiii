import crypto from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Client } from '@libsql/client';
import { catatAudit } from '../auth/audit';
import {
	hariIniWib,
	hashLisensi,
	periksaLisensi,
	rapikanTeks,
	type Lisensi
} from '../license/format';
import { bukaPemTerenkripsi, enkripsiKunciPrivat } from '../license/vault';

type LegacyProductEntry = {
	nama: string;
	publicKey: string;
	dibuat: string;
};

export type MigrationOptions = {
	legacyDir: string;
	db: Client;
	importKeys?: boolean;
	legacyPassphrase?: string;
	signingPassphrase?: string;
	masterKey?: string;
	excludeProducts?: string[];
	onProgress?: (message: string) => void;
};

export type MigrationReport = {
	productsProcessed: number;
	keysImported: number;
	clientsCreatedOrMatched: number;
	subscriptionsUpdated: number;
	licensesImported: number;
	licensesSkippedExisting: number;
	duplicateIdsMarked: string[];
	sequencesByYear: Record<number, number>;
};

function pecahCsv(baris: string): string[] {
	const hasil: string[] = [];
	let nilai = '';
	let dalamKutip = false;
	for (let i = 0; i < baris.length; i++) {
		const huruf = baris[i];
		if (dalamKutip) {
			if (huruf === '"' && baris[i + 1] === '"') {
				nilai += '"';
				i++;
			} else if (huruf === '"') {
				dalamKutip = false;
			} else {
				nilai += huruf;
			}
		} else if (huruf === '"') {
			dalamKutip = true;
		} else if (huruf === ',') {
			hasil.push(nilai);
			nilai = '';
		} else {
			nilai += huruf;
		}
	}
	hasil.push(nilai);
	return hasil;
}

function inferKategoriKlien(pemegang: string, produk: string): string {
	const lower = pemegang.toLowerCase();
	if (
		lower.includes('uji') ||
		lower.includes('sementara') ||
		lower.includes('pengembang') ||
		lower.includes('kemal office studio')
	) {
		return 'Internal';
	}
	if (lower.includes('sppg')) return 'SPPG';
	if (
		lower.includes('sekolah') ||
		lower.includes('smk') ||
		lower.includes('sma') ||
		lower.includes('smp') ||
		lower.includes('sd ') ||
		lower.includes('yayasan') ||
		lower.includes('madrasah')
	) {
		return 'Sekolah';
	}
	if (produk === 'kos-absensi-perusahaan') return 'Perusahaan';
	return 'Lainnya';
}

function tipePerangkatDariKode(kode: string): 'desktop' | 'mobile' | 'web_server' {
	if (kode.startsWith('A-')) return 'mobile';
	if (kode.startsWith('S-')) return 'web_server';
	return 'desktop';
}

async function seedDefaults(db: Client): Promise<void> {
	const presetCount = await db.execute(`SELECT COUNT(*) AS cnt FROM license_presets`);
	if (Number(presetCount.rows[0]?.cnt ?? 0) === 0) {
		const now = new Date().toISOString();
		const presets = [
			{
				id: 'preset-trial-14',
				name: 'Trial 14 Hari',
				type: 'sewa',
				duration: 14,
				updates: 365,
				price: 0,
				order: 1
			},
			{
				id: 'preset-sewa-30',
				name: 'Sewa Bulanan 30 Hari',
				type: 'sewa',
				duration: 30,
				updates: 365,
				price: 0,
				order: 2
			},
			{
				id: 'preset-sewa-365',
				name: 'Sewa Tahunan 365 Hari',
				type: 'sewa',
				duration: 365,
				updates: 365,
				price: 0,
				order: 3
			},
			{
				id: 'preset-beli-putus',
				name: 'Beli Putus + Update 1 Tahun',
				type: 'beli_putus',
				duration: null,
				updates: 365,
				price: 0,
				order: 4
			}
		];
		for (const p of presets) {
			await db.execute({
				sql: `INSERT OR IGNORE INTO license_presets
				      (id, product_code, name, license_type, duration_days, updates_days, default_price_idr, kunci_mobile, sort_order, created_at)
				      VALUES (?, NULL, ?, ?, ?, ?, ?, 0, ?, ?)`,
				args: [p.id, p.name, p.type, p.duration, p.updates, p.price, p.order, now]
			});
		}
	}

	const defaultTemplates = JSON.stringify({
		pengingat_jatuh_tempo:
			'Halo Bapak/Ibu {pic} ({instansi}), kami dari Kemal Office Studio mengingatkan bahwa langganan {produk} akan jatuh tempo pada {jatuh_tempo} sebesar {nominal}. Terima kasih.',
		penagihan_lewat:
			'Halo Bapak/Ibu {pic} ({instansi}), tagihan {nomor_invoice} untuk {produk} sebesar {nominal} telah melewati jatuh tempo ({jatuh_tempo}). Mohon konfirmasi pembayarannya. Terima kasih.',
		kirim_lisensi:
			'Halo Bapak/Ibu {pic} ({instansi}), berikut lisensi {produk} ({kode_lisensi}) yang siap digunakan. Silakan tempel di menu Lisensi aplikasi atau klik Sinkronkan Status.',
		konfirmasi_lunas:
			'Terima kasih Bapak/Ibu {pic} ({instansi}), pembayaran untuk tagihan {nomor_invoice} ({produk}) sebesar {nominal} telah kami terima lunas.'
	});

	await db.execute({
		sql: `INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)`,
		args: ['wa_templates_v1', defaultTemplates, new Date().toISOString()]
	});
}

export async function migrasikanDataLama(opts: MigrationOptions): Promise<MigrationReport> {
	const { legacyDir, db } = opts;
	const produkJsonPath = join(legacyDir, 'produk.json');
	if (!existsSync(produkJsonPath)) {
		throw new Error(`Berkas produk.json tidak ditemukan di ${legacyDir}`);
	}

	const produkMap = JSON.parse(readFileSync(produkJsonPath, 'utf8')) as Record<
		string,
		LegacyProductEntry
	>;
	const excluded = new Set(
		(opts.excludeProducts ?? []).map((p) => p.trim()).filter(Boolean)
	);
	const now = new Date().toISOString();
	let productsProcessed = 0;
	let keysImported = 0;

	for (const [code, info] of Object.entries(produkMap)) {
		if (excluded.has(code)) continue;
		opts.onProgress?.(`Memproses produk ${code}...`);
		await db.execute({
			sql: `INSERT INTO products (code, name, public_key_hex, created_at, updated_at)
			      VALUES (?, ?, ?, ?, ?)
			      ON CONFLICT(code) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
			args: [code, info.nama, info.publicKey, `${info.dibuat}T00:00:00Z`, now]
		});
		productsProcessed++;

		if (opts.importKeys) {
			if (!opts.legacyPassphrase || !opts.signingPassphrase) {
				throw new Error(
					'Import kunci membutuhkan legacyPassphrase dan signingPassphrase.'
				);
			}
			const pemPath = join(legacyDir, 'kunci', `${code}.pem`);
			if (existsSync(pemPath)) {
				const pemText = readFileSync(pemPath, 'utf8');
				const kunciPrivat = bukaPemTerenkripsi(pemText, opts.legacyPassphrase, info.publicKey);
				const enc = enkripsiKunciPrivat(kunciPrivat, opts.signingPassphrase, opts.masterKey);
				await db.execute({
					sql: `UPDATE products
					      SET encrypted_private_key = ?, key_salt = ?, key_iv = ?, key_tag = ?, updated_at = ?
					      WHERE code = ?`,
					args: [
						enc.encryptedPrivateKey,
						enc.keySalt,
						enc.keyIv,
						enc.keyTag,
						now,
						code
					]
				});
				keysImported++;
			}
		}
	}

	const registerPath = join(legacyDir, 'terbit', 'register.csv');
	type ParsedItem = {
		lisensi: Lisensi;
		teks: string;
		hash: string;
		filePath: string;
	};

	const parsedItems: ParsedItem[] = [];
	const seenFilePaths = new Set<string>();

	const prosesBerkasLic = (filePath: string, expectedProduk?: string) => {
		if (expectedProduk && excluded.has(expectedProduk)) return;
		const normPath = filePath.replace(/\\/g, '/');
		if (seenFilePaths.has(normPath) || !existsSync(filePath)) return;
		seenFilePaths.add(normPath);

		const teks = rapikanTeks(readFileSync(filePath, 'utf8'));
		let produkCode = expectedProduk;
		if (!produkCode) {
			const parts = teks.split('.');
			if (parts.length === 3) {
				const payload = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as {
					produk?: string;
				};
				produkCode = payload.produk;
			}
		}
		if (produkCode && excluded.has(produkCode)) return;
		if (!produkCode || !produkMap[produkCode]) {
			throw new Error(`Produk tidak dikenal pada berkas ${filePath}`);
		}
		const lisensi = periksaLisensi(teks, produkMap[produkCode].publicKey);
		parsedItems.push({
			lisensi,
			teks,
			hash: hashLisensi(teks),
			filePath
		});
	};

	if (existsSync(registerPath)) {
		const lines = readFileSync(registerPath, 'utf8')
			.split(/\r?\n/)
			.slice(1)
			.filter((line) => line.trim().length > 0);

		for (const line of lines) {
			const cols = pecahCsv(line);
			const produk = cols[1] ?? '';
			if (excluded.has(produk)) continue;
			const berkasCol = cols[9] ?? '';
			const fileName = basename(berkasCol.replace(/\\/g, '/'));
			const candidate = join(legacyDir, 'terbit', produk, fileName);
			prosesBerkasLic(candidate, produk);
		}
	}

	// Sapu berkas .lic lain di terbit/ jika ada yang belum tercatat di register.csv
	const dirTerbit = join(legacyDir, 'terbit');
	if (existsSync(dirTerbit)) {
		for (const entry of readdirSync(dirTerbit, { withFileTypes: true })) {
			if (!entry.isDirectory() || excluded.has(entry.name)) continue;
			const produkDir = join(dirTerbit, entry.name);
			for (const file of readdirSync(produkDir)) {
				if (file.endsWith('.lic')) {
					prosesBerkasLic(join(produkDir, file), entry.name);
				}
			}
		}
	}

	// Hitung duplikat nomor lisensi (mis. LIS-2026-0021, 0024, 0029)
	const codeCounts = new Map<string, number>();
	for (const item of parsedItems) {
		codeCounts.set(item.lisensi.id, (codeCounts.get(item.lisensi.id) ?? 0) + 1);
	}
	const duplicateIds = [...codeCounts.entries()]
		.filter(([, count]) => count > 1)
		.map(([id]) => id)
		.sort();
	const duplicateSet = new Set(duplicateIds);

	const todayWib = hariIniWib();
	const clientCache = new Map<string, string>();
	const subCache = new Map<string, string>();
	const lastLicenseBySub = new Map<string, { uid: string; lisensi: Lisensi }>();
	const maxSeqByYear: Record<number, number> = {};

	let licensesImported = 0;
	let licensesSkippedExisting = 0;
	opts.onProgress?.(`Ditemukan ${parsedItems.length} berkas lisensi, memulai sinkronisasi...`);

	for (let idx = 0; idx < parsedItems.length; idx++) {
		const item = parsedItems[idx]!;
		if ((idx + 1) % 5 === 0 || idx + 1 === parsedItems.length) {
			opts.onProgress?.(`  Lisensi ${idx + 1}/${parsedItems.length} (${item.lisensi.id})...`);
		}
		const { lisensi, teks, hash, filePath } = item;
		const normName = lisensi.pemegang.trim().toLowerCase();

		let clientId = clientCache.get(normName);
		if (!clientId) {
			const existingClient = await db.execute({
				sql: `SELECT id FROM clients WHERE normalized_name = ?`,
				args: [normName]
			});
			if (existingClient.rows[0]) {
				clientId = String(existingClient.rows[0].id);
			} else {
				clientId = crypto.randomUUID();
				await db.execute({
					sql: `INSERT INTO clients (id, name, normalized_name, category, created_at, updated_at)
					      VALUES (?, ?, ?, ?, ?, ?)`,
					args: [
						clientId,
						lisensi.pemegang,
						normName,
						inferKategoriKlien(lisensi.pemegang, lisensi.produk),
						now,
						now
					]
				});
			}
			clientCache.set(normName, clientId);
		}

		const subKey = `${clientId}::${lisensi.produk}`;
		let subscriptionId = subCache.get(subKey);
		if (!subscriptionId) {
			const existingSub = await db.execute({
				sql: `SELECT id FROM client_subscriptions WHERE client_id = ? AND product_code = ?`,
				args: [clientId, lisensi.produk]
			});
			if (existingSub.rows[0]) {
				subscriptionId = String(existingSub.rows[0].id);
			} else {
				subscriptionId = crypto.randomUUID();
				await db.execute({
					sql: `INSERT INTO client_subscriptions (id, client_id, product_code, status, created_at, updated_at)
					      VALUES (?, ?, ?, 'aktif', ?, ?)`,
					args: [subscriptionId, clientId, lisensi.produk, now, now]
				});
			}
			subCache.set(subKey, subscriptionId);
		}

		for (const devCode of lisensi.perangkat) {
			await db.execute({
				sql: `INSERT OR IGNORE INTO client_devices
				      (id, client_id, device_code, device_type, status, created_at, updated_at)
				      VALUES (?, ?, ?, ?, 'aktif', ?, ?)`,
				args: [
					crypto.randomUUID(),
					clientId,
					devCode,
					tipePerangkatDariKode(devCode),
					now,
					now
				]
			});
		}

		if (lisensi.instance_web) {
			await db.execute({
				sql: `INSERT OR IGNORE INTO client_devices
				      (id, client_id, device_code, device_type, status, created_at, updated_at)
				      VALUES (?, ?, ?, 'web_server', 'aktif', ?, ?)`,
				args: [crypto.randomUUID(), clientId, lisensi.instance_web, now, now]
			});
		}

		for (const domain of lisensi.website ?? []) {
			await db.execute({
				sql: `INSERT OR IGNORE INTO client_websites (id, client_id, domain, status, created_at)
				      VALUES (?, ?, ?, 'aktif', ?)`,
				args: [crypto.randomUUID(), clientId, domain, now]
			});
		}

		const existingLic = await db.execute({
			sql: `SELECT uid FROM licenses WHERE license_hash = ?`,
			args: [hash]
		});

		let licenseUid: string;
		const prev = lastLicenseBySub.get(subKey);

		if (existingLic.rows[0]) {
			licenseUid = String(existingLic.rows[0].uid);
			licensesSkippedExisting++;
		} else {
			licenseUid = crypto.randomUUID();
			const isDup = duplicateSet.has(lisensi.id) ? 1 : 0;
			await db.execute({
				sql: `INSERT INTO licenses (
					uid, license_code, product_code, client_id, subscription_id,
					holder_name, license_type, issued_date, updates_until, expires_at,
					devices_json, kunci_mobile, instance_web, websites_json,
					license_text, license_hash, parent_license_uid, invoice_id,
					is_legacy_duplicate, legacy_file_path, created_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
				args: [
					licenseUid,
					lisensi.id,
					lisensi.produk,
					clientId,
					subscriptionId,
					lisensi.pemegang,
					lisensi.jenis,
					lisensi.terbit,
					lisensi.pembaruan_sampai,
					lisensi.berlaku_sampai,
					JSON.stringify(lisensi.perangkat),
					lisensi.kunci_mobile ? 1 : 0,
					lisensi.instance_web ?? null,
					JSON.stringify(lisensi.website ?? []),
					teks,
					hash,
					prev?.uid ?? null,
					isDup,
					filePath,
					`${lisensi.terbit}T00:00:00Z`
				]
			});
			licensesImported++;
		}

		lastLicenseBySub.set(subKey, { uid: licenseUid, lisensi });

		const match = /^LIS-(\d{4})-(\d+)$/.exec(lisensi.id);
		if (match) {
			const yr = Number(match[1]);
			const num = Number(match[2]);
			maxSeqByYear[yr] = Math.max(maxSeqByYear[yr] ?? 0, num);
		}
	}

	for (const [subKey, latest] of lastLicenseBySub.entries()) {
		const subscriptionId = subCache.get(subKey)!;
		const status =
			latest.lisensi.jenis === 'sewa' &&
			latest.lisensi.berlaku_sampai !== null &&
			latest.lisensi.berlaku_sampai < todayWib
				? 'nonaktif'
				: 'aktif';

		await db.execute({
			sql: `UPDATE client_subscriptions
			      SET active_license_uid = ?, status = ?, updated_at = ?
			      WHERE id = ?`,
			args: [latest.uid, status, now, subscriptionId]
		});
	}

	for (const [yearStr, maxNum] of Object.entries(maxSeqByYear)) {
		const year = Number(yearStr);
		await db.execute({
			sql: `INSERT INTO license_sequences (year, last_number)
			      VALUES (?, ?)
			      ON CONFLICT(year) DO UPDATE SET last_number = MAX(license_sequences.last_number, excluded.last_number)`,
			args: [year, maxNum]
		});
	}

	await seedDefaults(db);

	const report: MigrationReport = {
		productsProcessed,
		keysImported,
		clientsCreatedOrMatched: clientCache.size,
		subscriptionsUpdated: subCache.size,
		licensesImported,
		licensesSkippedExisting,
		duplicateIdsMarked: duplicateIds,
		sequencesByYear: maxSeqByYear
	};

	await catatAudit(db, {
		action: 'migration_run',
		targetType: 'system',
		detail: report
	});

	return report;
}
