import type crypto from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
import type { Client } from '@libsql/client';
import { catatAudit } from '../auth/audit';
import {
	alamatWebsiteSah,
	hariIniWib,
	type Jenis,
	normalisasiKodePerangkat,
	POLA_KODE_INSTANCE,
	POLA_KODE_PERANGKAT
} from './format';
import { type IssuedLicenseResult, terbitkanLisensiBaru } from './issue';
import { dekripsiKunciPrivat } from './vault';
import { normalisasiWa } from '$lib/utils/detect';

export const BULK_CSV_TEMPLATE =
	'nama_instansi,pic,no_wa,produk,jenis,hari,kode_perangkat,instance_web,website,kunci_mobile\n' +
	'SMK Negeri 1 Contoh,Budi Santoso,081234567890,kos-absensi,sewa,365,W-1A2B-3C4D-5E6F-7A8B,S-4C1D-88AA-02F3-7B19,absensi.smkn1contoh.sch.id,false\n';

export type BulkRowInput = {
	nama_instansi: string;
	pic?: string;
	no_wa?: string;
	produk: string;
	jenis: Jenis;
	hari: number;
	kode_perangkat: string;
	instance_web?: string;
	website?: string;
	kunci_mobile?: boolean;
};

export type BulkRowValidation = {
	rowIndex: number;
	input: BulkRowInput;
	valid: boolean;
	errors: string[];
	normalizedDevices: string[];
	normalizedInstanceWeb?: string;
	normalizedWebsites: string[];
};

function pecahCsvBaris(baris: string): string[] {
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

export function parseBulkCsv(csvText: string): BulkRowInput[] {
	const cleaned = csvText.replace(/^\uFEFF/, '');
	const lines = cleaned
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);

	if (lines.length === 0) return [];

	const firstCols = pecahCsvBaris(lines[0]!).map((c) => c.trim().toLowerCase());
	const hasHeader =
		firstCols.includes('nama_instansi') || firstCols.includes('produk') || firstCols.includes('jenis');
	const dataLines = hasHeader ? lines.slice(1) : lines;

	return dataLines.map((line) => {
		const cols = pecahCsvBaris(line);
		const rawJenis = (cols[4] ?? 'sewa').trim().toLowerCase();
		const jenis: Jenis = rawJenis === 'beli_putus' ? 'beli_putus' : 'sewa';
		const rawHari = Number((cols[5] ?? '365').trim());
		const rawKunci = (cols[9] ?? 'false').trim().toLowerCase();

		return {
			nama_instansi: (cols[0] ?? '').trim(),
			pic: (cols[1] ?? '').trim(),
			no_wa: (cols[2] ?? '').trim(),
			produk: (cols[3] ?? '').trim().toLowerCase(),
			jenis,
			hari: Number.isFinite(rawHari) && rawHari > 0 ? Math.trunc(rawHari) : 365,
			kode_perangkat: (cols[6] ?? '').trim(),
			instance_web: (cols[7] ?? '').trim(),
			website: (cols[8] ?? '').trim(),
			kunci_mobile: rawKunci === 'true' || rawKunci === '1' || rawKunci === 'ya'
		};
	});
}

export async function validasiBarisMassal(
	db: Client,
	rows: BulkRowInput[]
): Promise<{
	allValid: boolean;
	validCount: number;
	invalidCount: number;
	results: BulkRowValidation[];
}> {
	const prodRes = await db.execute(
		`SELECT code, encrypted_private_key FROM products`
	);
	const prodMap = new Map<string, boolean>();
	for (const r of prodRes.rows) {
		prodMap.set(String(r.code), Boolean(r.encrypted_private_key));
	}

	const results: BulkRowValidation[] = rows.map((row, idx) => {
		const errors: string[] = [];
		const nama = row.nama_instansi.trim();
		if (!nama || nama.length > 120) {
			errors.push('Nama instansi wajib diisi (maks 120 karakter).');
		}

		const produk = row.produk.trim().toLowerCase();
		if (!prodMap.has(produk)) {
			errors.push(`Produk "${produk || '-'}" tidak terdaftar.`);
		} else if (!prodMap.get(produk)) {
			errors.push(`Vault kunci produk "${produk}" belum diimpor.`);
		}

		if (row.jenis !== 'sewa' && row.jenis !== 'beli_putus') {
			errors.push('Jenis harus "sewa" atau "beli_putus".');
		}
		if (!Number.isInteger(row.hari) || row.hari < 1 || row.hari > 3650) {
			errors.push('Hari harus bilangan bulat 1-3650.');
		}

		const devices = row.kode_perangkat
			.split(/[\s;]+/)
			.map(normalisasiKodePerangkat)
			.filter(Boolean);
		const uniqueDevices = [...new Set(devices)];
		for (const d of uniqueDevices) {
			if (!POLA_KODE_PERANGKAT.test(d)) {
				errors.push(`Kode perangkat tidak sah: ${d}`);
			}
		}

		const instanceWeb = row.instance_web?.trim()
			? normalisasiKodePerangkat(row.instance_web)
			: undefined;
		if (instanceWeb && !POLA_KODE_INSTANCE.test(instanceWeb)) {
			errors.push(`Kode instance Web tidak sah: ${instanceWeb}`);
		}

		const websites = [
			...new Set(
				(row.website ?? '')
					.split(/[\s;]+/)
					.map((w) => w.trim().toLowerCase())
					.filter(Boolean)
			)
		];
		if (websites.length > 0 && !instanceWeb) {
			errors.push('Website wajib disertai kode instance_web (S-...).');
		}
		for (const w of websites) {
			if (!alamatWebsiteSah(w)) {
				errors.push(`Alamat website tidak sah: ${w}`);
			}
		}

		return {
			rowIndex: idx + 1,
			input: { ...row, nama_instansi: nama, produk },
			valid: errors.length === 0,
			errors,
			normalizedDevices: uniqueDevices,
			normalizedInstanceWeb: instanceWeb,
			normalizedWebsites: websites
		};
	});

	const validCount = results.filter((r) => r.valid).length;
	return {
		allValid: results.length > 0 && validCount === results.length,
		validCount,
		invalidCount: results.length - validCount,
		results
	};
}

const csvCell = (nilai: string) =>
	/[",\n\r]/.test(nilai) ? `"${nilai.replaceAll('"', '""')}"` : nilai;

export async function eksekusiBulkDanZip(
	db: Client,
	opts: {
		rows: BulkRowInput[];
		passphrase: string;
		userId?: string | null;
		ipAddress?: string | null;
		masterKey?: string;
	}
): Promise<{
	items: IssuedLicenseResult[];
	zipBytes: Uint8Array;
	zipFileName: string;
}> {
	if (opts.rows.length === 0) {
		throw new Error('Tidak ada baris untuk diterbitkan.');
	}

	const validation = await validasiBarisMassal(db, opts.rows);
	if (!validation.allValid) {
		const firstBad = validation.results.find((r) => !r.valid)!;
		throw new Error(
			`Validasi gagal pada baris ${firstBad.rowIndex} (${firstBad.input.nama_instansi || '-'}): ${firstBad.errors.join(' ')}`
		);
	}

	// Pra-dekripsi semua kunci produk yang terlibat sebelum mengonsumsi nomor urut
	const usedProducts = [...new Set(validation.results.map((r) => r.input.produk))];
	const decryptedKeys = new Map<string, crypto.KeyObject>();
	for (const code of usedProducts) {
		const pRes = await db.execute({
			sql: `SELECT public_key_hex, encrypted_private_key, key_salt, key_iv, key_tag
			      FROM products WHERE code = ?`,
			args: [code]
		});
		const pRow = pRes.rows[0];
		if (!pRow?.encrypted_private_key) {
			throw new Error(`Vault kunci produk "${code}" belum tersedia.`);
		}
		decryptedKeys.set(
			code,
			dekripsiKunciPrivat(
				{
					encryptedPrivateKey: String(pRow.encrypted_private_key),
					keySalt: String(pRow.key_salt),
					keyIv: String(pRow.key_iv),
					keyTag: String(pRow.key_tag)
				},
				opts.passphrase,
				String(pRow.public_key_hex),
				opts.masterKey
			)
		);
	}

	const items: IssuedLicenseResult[] = [];
	const zipFiles: Record<string, Uint8Array> = {};
	const csvRows = [
		'id_lisensi,produk,nama_instansi,pic,no_wa,jenis,berlaku_sampai,nama_berkas,link_wa'
	];

	for (const row of validation.results) {
		const issued = await terbitkanLisensiBaru(db, {
			newClient: {
				name: row.input.nama_instansi,
				picName: row.input.pic?.trim() || null,
				picWa: row.input.no_wa ? normalisasiWa(row.input.no_wa) || null : null
			},
			productCode: row.input.produk,
			jenis: row.input.jenis,
			hari: row.input.jenis === 'sewa' ? row.input.hari : undefined,
			updateDays: row.input.jenis === 'beli_putus' ? row.input.hari : undefined,
			perangkat: row.normalizedDevices,
			kunciMobile: Boolean(row.input.kunci_mobile),
			instanceWeb: row.normalizedInstanceWeb,
			website: row.normalizedWebsites,
			passphrase: opts.passphrase,
			preDecryptedKey: decryptedKeys.get(row.input.produk),
			userId: opts.userId,
			ipAddress: opts.ipAddress,
			masterKey: opts.masterKey
		});

		items.push(issued);
		zipFiles[issued.fileName] = strToU8(`${issued.licenseText}\n`);
		csvRows.push(
			[
				issued.licenseCode,
				issued.productCode,
				issued.holderName,
				issued.picName ?? '',
				issued.picWa ?? '',
				issued.lisensi.jenis,
				issued.lisensi.berlaku_sampai ?? 'selamanya',
				issued.fileName,
				issued.waLink ?? ''
			]
				.map(csvCell)
				.join(',')
		);
	}

	zipFiles['rekap-pengiriman.csv'] = strToU8(`${csvRows.join('\n')}\n`);
	const zipBytes = zipSync(zipFiles, { level: 6 });
	const zipFileName = `lisensi-bulk-${hariIniWib()}.zip`;

	await catatAudit(db, {
		userId: opts.userId ?? null,
		action: 'license_bulk_issued',
		targetType: 'batch',
		targetId: zipFileName,
		detail: { count: items.length, products: usedProducts },
		ipAddress: opts.ipAddress ?? null
	});

	return { items, zipBytes, zipFileName };
}
