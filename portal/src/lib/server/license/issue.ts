import crypto from 'node:crypto';
import type { Client } from '@libsql/client';
import { catatAudit } from '../auth/audit';
import {
	buatTagihan,
	cekTagihanBelumLunasKlien
} from '../billing/invoices';
import { ambilNomorLisensiBerikutnya } from '../db/sequence';
import {
	akhirSewa,
	alamatWebsiteSah,
	hariIniWib,
	hashLisensi,
	type Jenis,
	type Lisensi,
	normalisasiKodePerangkat,
	periksaLisensi,
	rencanaPerpanjangan,
	tambahTahun,
	tandaTangani,
	tanggalSah,
	validasiLisensi
} from './format';
import { dekripsiKunciPrivat } from './vault';
import {
	buatLinkWa,
	isiTemplateWa,
	normalisasiWa,
	slugPemegang
} from '$lib/utils/detect';

const DEFAULT_WA_TEMPLATES: Record<string, string> = {
	kirim_lisensi:
		'Halo Bapak/Ibu {pic} ({instansi}), berikut lisensi {produk} ({kode_lisensi}) yang siap digunakan. Silakan tempel di menu Lisensi aplikasi atau klik Sinkronkan Status.'
};

export async function ambilTemplateWa(db: Client): Promise<Record<string, string>> {
	const res = await db.execute(
		`SELECT value FROM app_settings WHERE key = 'wa_templates_v1'`
	);
	const raw = res.rows[0]?.value ? String(res.rows[0].value) : null;
	if (!raw) return { ...DEFAULT_WA_TEMPLATES };
	try {
		return { ...DEFAULT_WA_TEMPLATES, ...(JSON.parse(raw) as Record<string, string>) };
	} catch {
		return { ...DEFAULT_WA_TEMPLATES };
	}
}

export type NewClientPayload = {
	name: string;
	category?: string;
	city?: string | null;
	picName?: string | null;
	picWa?: string | null;
	email?: string | null;
};

export type IssueLicenseInput = {
	clientId?: string;
	newClient?: NewClientPayload;
	productCode: string;
	jenis: Jenis;
	hari?: number;
	berlakuSampai?: string;
	updateDays?: number;
	perangkat: string[];
	kunciMobile: boolean;
	instanceWeb?: string;
	website?: string[];
	isTrial?: boolean;
	createInvoice?: {
		amountIdr: number;
		dueDate: string;
		notes?: string | null;
	};
	allowUnpaidBeliPutusOverride?: boolean;
	overrideReason?: string;
	passphrase: string;
	preDecryptedKey?: crypto.KeyObject;
	userId?: string | null;
	ipAddress?: string | null;
	masterKey?: string;
};

export class UnpaidBeliPutusError extends Error {
	unpaidCount: number;
	totalRemainingIdr: number;
	clientId: string;

	constructor(
		message: string,
		details: { unpaidCount: number; totalRemainingIdr: number; clientId: string }
	) {
		super(message);
		this.name = 'UnpaidBeliPutusError';
		this.unpaidCount = details.unpaidCount;
		this.totalRemainingIdr = details.totalRemainingIdr;
		this.clientId = details.clientId;
	}
}

export type IssuedLicenseResult = {
	uid: string;
	licenseCode: string;
	productCode: string;
	productName: string;
	clientId: string;
	holderName: string;
	picName: string | null;
	picWa: string | null;
	lisensi: Lisensi;
	licenseText: string;
	fileName: string;
	waLink: string | null;
};

function tipePerangkatDariKode(kode: string): 'desktop' | 'mobile' | 'web_server' {
	if (kode.startsWith('A-')) return 'mobile';
	if (kode.startsWith('S-')) return 'web_server';
	return 'desktop';
}

async function muatProdukDenganKunci(db: Client, productCode: string) {
	const res = await db.execute({
		sql: `SELECT code, name, public_key_hex, encrypted_private_key, key_salt, key_iv, key_tag
		      FROM products WHERE code = ?`,
		args: [productCode]
	});
	const row = res.rows[0];
	if (!row) {
		throw new Error(`Produk "${productCode}" tidak ditemukan.`);
	}
	if (!row.encrypted_private_key || !row.key_salt || !row.key_iv || !row.key_tag) {
		throw new Error(`Private key untuk produk "${productCode}" belum diimpor ke vault.`);
	}
	return {
		code: String(row.code),
		name: String(row.name),
		publicKeyHex: String(row.public_key_hex),
		encryptedRecord: {
			encryptedPrivateKey: String(row.encrypted_private_key),
			keySalt: String(row.key_salt),
			keyIv: String(row.key_iv),
			keyTag: String(row.key_tag)
		}
	};
}

async function sinkronkanAsetKlien(
	db: Client,
	clientId: string,
	lisensi: Lisensi,
	nowIso: string
): Promise<void> {
	for (const devCode of lisensi.perangkat) {
		await db.execute({
			sql: `INSERT OR IGNORE INTO client_devices
			      (id, client_id, device_code, device_type, status, created_at, updated_at)
			      VALUES (?, ?, ?, ?, 'aktif', ?, ?)`,
			args: [crypto.randomUUID(), clientId, devCode, tipePerangkatDariKode(devCode), nowIso, nowIso]
		});
	}
	if (lisensi.instance_web) {
		await db.execute({
			sql: `INSERT OR IGNORE INTO client_devices
			      (id, client_id, device_code, device_type, status, created_at, updated_at)
			      VALUES (?, ?, ?, 'web_server', 'aktif', ?, ?)`,
			args: [crypto.randomUUID(), clientId, lisensi.instance_web, nowIso, nowIso]
		});
	}
	for (const domain of lisensi.website ?? []) {
		await db.execute({
			sql: `INSERT OR IGNORE INTO client_websites (id, client_id, domain, status, created_at)
			      VALUES (?, ?, ?, 'aktif', ?)`,
			args: [crypto.randomUUID(), clientId, domain, nowIso]
		});
	}
}

export async function terbitkanLisensiBaru(
	db: Client,
	input: IssueLicenseInput
): Promise<IssuedLicenseResult> {
	const prod = await muatProdukDenganKunci(db, input.productCode);

	// Dekripsi kunci privat SEBELUM mengonsumsi nomor urut sequence
	const kunciPrivat =
		input.preDecryptedKey ??
		dekripsiKunciPrivat(
			prod.encryptedRecord,
			input.passphrase,
			prod.publicKeyHex,
			input.masterKey
		);

	const perangkat = [...new Set(input.perangkat.map(normalisasiKodePerangkat).filter(Boolean))];
	const instanceWeb = input.instanceWeb?.trim()
		? normalisasiKodePerangkat(input.instanceWeb)
		: undefined;
	const website = [
		...new Set((input.website ?? []).map((w) => w.trim().toLowerCase()).filter(Boolean))
	];
	for (const w of website) {
		if (!alamatWebsiteSah(w)) {
			throw new Error(`Alamat website tidak sah: ${w}.`);
		}
	}

	const terbit = hariIniWib();
	let berlakuSampai: string | null = null;
	let pembaruanSampai: string;

	if (input.jenis === 'sewa') {
		if (input.hari !== undefined && input.berlakuSampai !== undefined) {
			throw new Error('Pilih salah satu: jumlah hari sewa atau tanggal berlaku_sampai.');
		}
		if (input.berlakuSampai !== undefined) {
			if (!tanggalSah(input.berlakuSampai) || input.berlakuSampai < terbit) {
				throw new Error('Tanggal berlaku_sampai sewa tidak sah atau sebelum hari ini.');
			}
			berlakuSampai = input.berlakuSampai;
		} else {
			const hari = input.hari ?? 30;
			berlakuSampai = akhirSewa(terbit, hari);
		}
		const satuTahun = tambahTahun(terbit, 1);
		pembaruanSampai = berlakuSampai > satuTahun ? berlakuSampai : satuTahun;
	} else {
		const updateDays = input.updateDays ?? 365;
		pembaruanSampai =
			updateDays === 365 ? tambahTahun(terbit, 1) : akhirSewa(terbit, updateDays);
	}

	// Selesaikan atau buat instansi klien
	const nowIso = new Date().toISOString();
	let clientId = input.clientId?.trim() || '';
	let holderName = '';
	let picName: string | null = null;
	let picWa: string | null = null;

	if (clientId) {
		const cRes = await db.execute({
			sql: `SELECT id, name, pic_name, pic_wa FROM clients WHERE id = ?`,
			args: [clientId]
		});
		const cRow = cRes.rows[0];
		if (!cRow) throw new Error('Instansi klien tidak ditemukan.');
		holderName = String(cRow.name);
		picName = cRow.pic_name ? String(cRow.pic_name) : null;
		picWa = cRow.pic_wa ? String(cRow.pic_wa) : null;
	} else if (input.newClient) {
		const cleanName = input.newClient.name.trim();
		if (!cleanName) throw new Error('Nama instansi wajib diisi.');
		const normName = cleanName.toLowerCase();
		const existing = await db.execute({
			sql: `SELECT id, name, pic_name, pic_wa FROM clients WHERE normalized_name = ?`,
			args: [normName]
		});
		if (existing.rows[0]) {
			clientId = String(existing.rows[0].id);
			holderName = String(existing.rows[0].name);
			picName = existing.rows[0].pic_name ? String(existing.rows[0].pic_name) : null;
			picWa = existing.rows[0].pic_wa ? String(existing.rows[0].pic_wa) : null;
		} else {
			clientId = crypto.randomUUID();
			holderName = cleanName;
			picName = input.newClient.picName?.trim() || null;
			picWa = input.newClient.picWa ? normalisasiWa(input.newClient.picWa) || null : null;
			await db.execute({
				sql: `INSERT INTO clients (id, name, normalized_name, category, city, pic_name, pic_wa, email, created_at, updated_at)
				      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				args: [
					clientId,
					holderName,
					normName,
					input.newClient.category || 'Lainnya',
					input.newClient.city?.trim() || null,
					picName,
					picWa,
					input.newClient.email?.trim() || null,
					nowIso,
					nowIso
				]
			});
		}
	} else {
		throw new Error('Pilih instansi yang ada atau masukkan instansi baru.');
	}

	// Validasi payload sebelum mengambil nomor urut
	const draftLisensi: Lisensi = {
		v: 1,
		produk: prod.code,
		id: 'LIS-2026-0000',
		pemegang: holderName,
		jenis: input.jenis,
		terbit,
		pembaruan_sampai: pembaruanSampai,
		berlaku_sampai: berlakuSampai,
		perangkat,
		kunci_mobile: input.kunciMobile,
		...(instanceWeb ? { instance_web: instanceWeb } : {}),
		...(website.length > 0 ? { website } : {})
	};
	validasiLisensi(draftLisensi);

	// Guardrail Anti-Bocor beli_putus: cegah penerbitan beli_putus saat ada tagihan belum lunas/DP
	if (input.jenis === 'beli_putus') {
		const unpaid = await cekTagihanBelumLunasKlien(db, clientId);
		const newUnpaidAmount =
			input.createInvoice && input.createInvoice.amountIdr > 0
				? Math.round(input.createInvoice.amountIdr)
				: 0;
		if (unpaid.count > 0 || newUnpaidAmount > 0) {
			if (!input.allowUnpaidBeliPutusOverride) {
				throw new UnpaidBeliPutusError(
					'Klien masih memiliki tagihan Belum Bayar/DP atau tagihan baru belum lunas. Gunakan Trial/Sewa sementara atau lakukan Override dengan alasan.',
					{
						unpaidCount: unpaid.count + (newUnpaidAmount > 0 ? 1 : 0),
						totalRemainingIdr: unpaid.totalRemainingIdr + newUnpaidAmount,
						clientId
					}
				);
			}
			if (!input.overrideReason || input.overrideReason.trim().length < 5) {
				throw new Error('Override penerbitan beli_putus wajib menyertakan alasan minimal 5 karakter.');
			}
		}
	}

	const licenseCode = await ambilNomorLisensiBerikutnya(db, terbit);
	const lisensi: Lisensi = { ...draftLisensi, id: licenseCode };
	const licenseText = tandaTangani(lisensi, kunciPrivat);
	periksaLisensi(licenseText, prod.publicKeyHex);

	// Upsert langganan klien
	const subRes = await db.execute({
		sql: `SELECT id FROM client_subscriptions WHERE client_id = ? AND product_code = ?`,
		args: [clientId, prod.code]
	});
	const uid = crypto.randomUUID();
	const subStatus = input.isTrial ? 'trial' : 'aktif';
	let subscriptionId: string;

	if (subRes.rows[0]) {
		subscriptionId = String(subRes.rows[0].id);
		await db.execute({
			sql: `UPDATE client_subscriptions
			      SET active_license_uid = ?, status = ?, updated_at = ?
			      WHERE id = ?`,
			args: [uid, subStatus, nowIso, subscriptionId]
		});
	} else {
		subscriptionId = crypto.randomUUID();
		await db.execute({
			sql: `INSERT INTO client_subscriptions (id, client_id, product_code, status, active_license_uid, created_at, updated_at)
			      VALUES (?, ?, ?, ?, ?, ?, ?)`,
			args: [subscriptionId, clientId, prod.code, subStatus, uid, nowIso, nowIso]
		});
	}

	let createdInvoiceId: string | null = null;
	if (input.createInvoice && input.createInvoice.amountIdr > 0) {
		const inv = await buatTagihan(db, {
			clientId,
			subscriptionId,
			amountIdr: input.createInvoice.amountIdr,
			dueDate: input.createInvoice.dueDate,
			notes: input.createInvoice.notes ?? `Tagihan lisensi ${licenseCode} (${prod.code})`,
			userId: input.userId,
			ipAddress: input.ipAddress
		});
		createdInvoiceId = inv.id;
	}

	await db.execute({
		sql: `INSERT INTO licenses (
			uid, license_code, product_code, client_id, subscription_id,
			holder_name, license_type, issued_date, updates_until, expires_at,
			devices_json, kunci_mobile, instance_web, websites_json,
			license_text, license_hash, parent_license_uid, invoice_id,
			is_legacy_duplicate, legacy_file_path, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, NULL, ?)`,
		args: [
			uid,
			licenseCode,
			prod.code,
			clientId,
			subscriptionId,
			holderName,
			lisensi.jenis,
			lisensi.terbit,
			lisensi.pembaruan_sampai,
			lisensi.berlaku_sampai,
			JSON.stringify(lisensi.perangkat),
			lisensi.kunci_mobile ? 1 : 0,
			lisensi.instance_web ?? null,
			JSON.stringify(lisensi.website ?? []),
			licenseText,
			hashLisensi(licenseText),
			createdInvoiceId,
			nowIso
		]
	});

	await sinkronkanAsetKlien(db, clientId, lisensi, nowIso);

	if (input.jenis === 'beli_putus' && input.allowUnpaidBeliPutusOverride) {
		await catatAudit(db, {
			userId: input.userId ?? null,
			action: 'beli_putus_unpaid_override',
			targetType: 'license',
			targetId: licenseCode,
			detail: {
				clientId,
				reason: input.overrideReason?.trim() ?? ''
			},
			ipAddress: input.ipAddress ?? null
		});
	}

	await catatAudit(db, {
		userId: input.userId ?? null,
		action: 'license_issued',
		targetType: 'license',
		targetId: licenseCode,
		detail: { productCode: prod.code, clientId, jenis: lisensi.jenis },
		ipAddress: input.ipAddress ?? null
	});

	const templates = await ambilTemplateWa(db);
	const pesan = isiTemplateWa(templates.kirim_lisensi ?? DEFAULT_WA_TEMPLATES.kirim_lisensi!, {
		pic: picName || holderName,
		instansi: holderName,
		produk: prod.name,
		kode_lisensi: licenseCode,
		jatuh_tempo: lisensi.berlaku_sampai ?? 'Selamanya',
		nominal: '-',
		nomor_invoice: '-'
	});

	return {
		uid,
		licenseCode,
		productCode: prod.code,
		productName: prod.name,
		clientId,
		holderName,
		picName,
		picWa,
		lisensi,
		licenseText,
		fileName: `${licenseCode}_${slugPemegang(holderName)}.lic`,
		waLink: buatLinkWa(picWa, pesan)
	};
}

export type RenewLicenseInput = {
	oldLicenseUid: string;
	hari?: number;
	berlakuSampai?: string;
	tambahPerangkat?: string[];
	replacePerangkat?: string[];
	instanceWeb?: string;
	clearInstanceWeb?: boolean;
	tambahWebsite?: string[];
	replaceWebsite?: string[];
	kunciMobile?: boolean;
	passphrase: string;
	userId?: string | null;
	ipAddress?: string | null;
	masterKey?: string;
};

export async function perpanjangLisensi(
	db: Client,
	input: RenewLicenseInput
): Promise<IssuedLicenseResult> {
	const oldRes = await db.execute({
		sql: `SELECT l.uid, l.license_code, l.product_code, l.client_id, l.subscription_id,
		             l.license_text, l.is_legacy_duplicate,
		             c.name AS client_name, c.pic_name, c.pic_wa
		      FROM licenses l
		      JOIN clients c ON c.id = l.client_id
		      WHERE l.uid = ?`,
		args: [input.oldLicenseUid]
	});
	const oldRow = oldRes.rows[0];
	if (!oldRow) throw new Error('Lisensi lama tidak ditemukan.');
	if (Number(oldRow.is_legacy_duplicate) === 1) {
		throw new Error(
			`Lisensi ${String(oldRow.license_code)} adalah arsip nomor ganda lama. Terbitkan lisensi baru melalui menu Terbit Cepat.`
		);
	}

	const prod = await muatProdukDenganKunci(db, String(oldRow.product_code));
	const lama = periksaLisensi(String(oldRow.license_text), prod.publicKeyHex);

	// Dekripsi kunci privat sebelum mengambil nomor urut
	const kunciPrivat = dekripsiKunciPrivat(
		prod.encryptedRecord,
		input.passphrase,
		prod.publicKeyHex,
		input.masterKey
	);

	const terbit = hariIniWib();
	const hasExplicitReplacement =
		input.replacePerangkat !== undefined ||
		input.replaceWebsite !== undefined ||
		input.clearInstanceWeb === true ||
		(input.kunciMobile !== undefined && input.kunciMobile !== lama.kunci_mobile);

	let kandidat: Lisensi;
	if (!hasExplicitReplacement) {
		kandidat = rencanaPerpanjangan(lama, {
			hari: input.hari,
			berlakuSampai: input.berlakuSampai,
			hariIni: terbit,
			tambahPerangkat: input.tambahPerangkat,
			instanceWeb: input.instanceWeb,
			tambahWebsite: input.tambahWebsite,
			id: 'LIS-2026-0000'
		});
	} else {
		// Gunakan rencanaPerpanjangan untuk kalkulasi tanggal jika hari/berlakuSampai diisi
		let base: Lisensi = { ...lama, id: 'LIS-2026-0000', terbit };
		if (input.hari !== undefined || input.berlakuSampai !== undefined) {
			base = rencanaPerpanjangan(lama, {
				hari: input.hari,
				berlakuSampai: input.berlakuSampai,
				hariIni: terbit,
				id: 'LIS-2026-0000'
			});
		}

		const nextPerangkat =
			input.replacePerangkat !== undefined
				? [...new Set(input.replacePerangkat.map(normalisasiKodePerangkat).filter(Boolean))]
				: [...base.perangkat];

		const nextInstanceWeb = input.clearInstanceWeb
			? undefined
			: input.instanceWeb?.trim()
				? normalisasiKodePerangkat(input.instanceWeb)
				: base.instance_web;

		const nextWebsite =
			input.replaceWebsite !== undefined
				? [...new Set(input.replaceWebsite.map((w) => w.trim().toLowerCase()).filter(Boolean))]
				: [...(base.website ?? [])];

		const nextKunciMobile =
			input.kunciMobile !== undefined ? input.kunciMobile : base.kunci_mobile;

		const nextObj: Lisensi = {
			v: 1,
			produk: base.produk,
			id: 'LIS-2026-0000',
			pemegang: base.pemegang,
			jenis: base.jenis,
			terbit,
			pembaruan_sampai: base.pembaruan_sampai,
			berlaku_sampai: base.berlaku_sampai,
			perangkat: nextPerangkat,
			kunci_mobile: nextKunciMobile,
			...(nextInstanceWeb ? { instance_web: nextInstanceWeb } : {}),
			...(nextWebsite.length > 0 && nextInstanceWeb ? { website: nextWebsite } : {})
		};
		kandidat = validasiLisensi(nextObj);
	}

	const newLicenseCode = await ambilNomorLisensiBerikutnya(db, terbit);
	const lisensiBaru: Lisensi = { ...kandidat, id: newLicenseCode };
	const licenseText = tandaTangani(lisensiBaru, kunciPrivat);
	periksaLisensi(licenseText, prod.publicKeyHex);

	const nowIso = new Date().toISOString();
	const newUid = crypto.randomUUID();
	const clientId = String(oldRow.client_id);
	const subscriptionId = oldRow.subscription_id ? String(oldRow.subscription_id) : null;

	await db.execute({
		sql: `INSERT INTO licenses (
			uid, license_code, product_code, client_id, subscription_id,
			holder_name, license_type, issued_date, updates_until, expires_at,
			devices_json, kunci_mobile, instance_web, websites_json,
			license_text, license_hash, parent_license_uid, invoice_id,
			is_legacy_duplicate, legacy_file_path, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, NULL, ?)`,
		args: [
			newUid,
			newLicenseCode,
			prod.code,
			clientId,
			subscriptionId,
			lisensiBaru.pemegang,
			lisensiBaru.jenis,
			lisensiBaru.terbit,
			lisensiBaru.pembaruan_sampai,
			lisensiBaru.berlaku_sampai,
			JSON.stringify(lisensiBaru.perangkat),
			lisensiBaru.kunci_mobile ? 1 : 0,
			lisensiBaru.instance_web ?? null,
			JSON.stringify(lisensiBaru.website ?? []),
			licenseText,
			hashLisensi(licenseText),
			String(oldRow.uid),
			nowIso
		]
	});

	if (subscriptionId) {
		await db.execute({
			sql: `UPDATE client_subscriptions
			      SET active_license_uid = ?, status = 'aktif', updated_at = ?
			      WHERE id = ?`,
			args: [newUid, nowIso, subscriptionId]
		});
	}

	await sinkronkanAsetKlien(db, clientId, lisensiBaru, nowIso);

	await catatAudit(db, {
		userId: input.userId ?? null,
		action: 'license_renewed',
		targetType: 'license',
		targetId: newLicenseCode,
		detail: { parentCode: String(oldRow.license_code), productCode: prod.code, clientId },
		ipAddress: input.ipAddress ?? null
	});

	const picName = oldRow.pic_name ? String(oldRow.pic_name) : null;
	const picWa = oldRow.pic_wa ? String(oldRow.pic_wa) : null;
	const templates = await ambilTemplateWa(db);
	const pesan = isiTemplateWa(templates.kirim_lisensi ?? DEFAULT_WA_TEMPLATES.kirim_lisensi!, {
		pic: picName || lisensiBaru.pemegang,
		instansi: lisensiBaru.pemegang,
		produk: prod.name,
		kode_lisensi: newLicenseCode,
		jatuh_tempo: lisensiBaru.berlaku_sampai ?? 'Selamanya',
		nominal: '-',
		nomor_invoice: '-'
	});

	return {
		uid: newUid,
		licenseCode: newLicenseCode,
		productCode: prod.code,
		productName: prod.name,
		clientId,
		holderName: lisensiBaru.pemegang,
		picName,
		picWa,
		lisensi: lisensiBaru,
		licenseText,
		fileName: `${newLicenseCode}_${slugPemegang(lisensiBaru.pemegang)}.lic`,
		waLink: buatLinkWa(picWa, pesan)
	};
}
