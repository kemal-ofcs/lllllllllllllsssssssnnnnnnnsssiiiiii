import type { Client } from '@libsql/client';
import {
	type Directive,
	hariIniWib,
	hashLisensi,
	intipDirective,
	intipPayload,
	type Lisensi,
	periksaDirective,
	periksaLisensi,
	PREFIX,
	PREFIX_DIRECTIVE,
	rapikanTeks,
	tambahHari
} from './format';

export type DecodedLicenseResult = {
	kind: 'LIS1';
	productCode: string;
	productName: string;
	lisensi: Lisensi;
	validityState: 'beli_putus' | 'aktif' | 'akan_habis' | 'kedaluwarsa';
	dbMatch: {
		uid: string;
		clientId: string;
		clientName: string;
		isLegacyDuplicate: boolean;
		exactHashMatch: boolean;
	} | null;
};

export type DecodedDirectiveResult = {
	kind: 'LDIR1';
	productCode: string;
	productName: string;
	directive: Directive;
	dbMatch: {
		uid: string;
		clientId: string;
		clientName: string;
	} | null;
};

export type DecodeResult = DecodedLicenseResult | DecodedDirectiveResult;

export async function periksaTeksDenganDb(
	db: Client,
	rawText: string
): Promise<DecodeResult> {
	const compact = rapikanTeks(rawText);
	if (!compact) {
		throw new Error('Tempel teks lisensi LIS1 atau unggah berkas .lic terlebih dahulu.');
	}

	if (compact.startsWith(`${PREFIX_DIRECTIVE}.`)) {
		const rawPayload = intipDirective(compact);
		const produk = String(rawPayload.produk ?? '');
		const prodRes = await db.execute({
			sql: `SELECT code, name, public_key_hex FROM products WHERE code = ?`,
			args: [produk]
		});
		const prod = prodRes.rows[0];
		if (!prod) {
			throw new Error(`Produk "${produk || '-'}" belum terdaftar di portal.`);
		}

		const directive = periksaDirective(compact, String(prod.public_key_hex));
		const licRes = await db.execute({
			sql: `SELECT l.uid, l.client_id, c.name AS client_name
			      FROM licenses l
			      JOIN clients c ON c.id = l.client_id
			      WHERE l.license_code = ? AND l.is_legacy_duplicate = 0
			      LIMIT 1`,
			args: [directive.license_id]
		});
		const licRow = licRes.rows[0];

		return {
			kind: 'LDIR1',
			productCode: String(prod.code),
			productName: String(prod.name),
			directive,
			dbMatch: licRow
				? {
						uid: String(licRow.uid),
						clientId: String(licRow.client_id),
						clientName: String(licRow.client_name)
					}
				: null
		};
	}

	if (!compact.startsWith(`${PREFIX}.`)) {
		throw new Error('Format tidak dikenali. Teks harus diawali LIS1. atau LDIR1.');
	}

	const rawPayload = intipPayload(compact);
	const produk = String(rawPayload.produk ?? '');
	const prodRes = await db.execute({
		sql: `SELECT code, name, public_key_hex FROM products WHERE code = ?`,
		args: [produk]
	});
	const prod = prodRes.rows[0];
	if (!prod) {
		throw new Error(`Produk "${produk || '-'}" belum terdaftar di portal.`);
	}

	const lisensi = periksaLisensi(compact, String(prod.public_key_hex));
	const hash = hashLisensi(compact);

	let licRes = await db.execute({
		sql: `SELECT l.uid, l.client_id, l.is_legacy_duplicate, c.name AS client_name
		      FROM licenses l
		      JOIN clients c ON c.id = l.client_id
		      WHERE l.license_hash = ?
		      LIMIT 1`,
		args: [hash]
	});
	let exactHashMatch = licRes.rows.length > 0;

	if (!licRes.rows[0]) {
		licRes = await db.execute({
			sql: `SELECT l.uid, l.client_id, l.is_legacy_duplicate, c.name AS client_name
			      FROM licenses l
			      JOIN clients c ON c.id = l.client_id
			      WHERE l.license_code = ?
			      LIMIT 1`,
			args: [lisensi.id]
		});
		exactHashMatch = false;
	}

	const licRow = licRes.rows[0];
	const today = hariIniWib();
	let validityState: DecodedLicenseResult['validityState'] = 'beli_putus';
	if (lisensi.jenis === 'sewa' && lisensi.berlaku_sampai) {
		if (lisensi.berlaku_sampai < today) {
			validityState = 'kedaluwarsa';
		} else if (lisensi.berlaku_sampai <= tambahHari(today, 14)) {
			validityState = 'akan_habis';
		} else {
			validityState = 'aktif';
		}
	}

	return {
		kind: 'LIS1',
		productCode: String(prod.code),
		productName: String(prod.name),
		lisensi,
		validityState,
		dbMatch: licRow
			? {
					uid: String(licRow.uid),
					clientId: String(licRow.client_id),
					clientName: String(licRow.client_name),
					isLegacyDuplicate: Number(licRow.is_legacy_duplicate) === 1,
					exactHashMatch
				}
			: null
	};
}
