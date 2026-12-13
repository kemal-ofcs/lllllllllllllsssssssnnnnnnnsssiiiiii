/**
 * Format lisensi `LIS1` dan directive online `LDIR1`.
 *
 * Bentuk teks `LIS1`: `LIS1.<payload base64url>.<tanda tangan base64url>`, tanpa
 * padding. Tanda tangan Ed25519 dihitung atas BYTE `LIS1.<payload base64url>`
 * persis seperti tertulis.
 *
 * Bentuk teks `LDIR1`: `LDIR1.<payload base64url>.<tanda tangan base64url>`,
 * menggunakan pasangan kunci produk yang sama.
 */
import crypto from 'node:crypto';

export const PREFIX = 'LIS1';
export const PREFIX_DIRECTIVE = 'LDIR1';
export const JENIS = ['beli_putus', 'sewa'] as const;
export type Jenis = (typeof JENIS)[number];

export const AKSI_DIRECTIVE = ['ok', 'warning', 'suspended', 'revoked'] as const;
export type AksiDirective = (typeof AKSI_DIRECTIVE)[number];

export type Lisensi = {
	v: 1;
	produk: string;
	id: string;
	pemegang: string;
	jenis: Jenis;
	terbit: string;
	pembaruan_sampai: string;
	berlaku_sampai: string | null;
	perangkat: string[];
	kunci_mobile: boolean;
	instance_web?: string;
	website?: string[];
};

export type Directive = {
	v: 1;
	produk: string;
	license_id: string;
	seq: number;
	issued_at: string;
	action: AksiDirective;
	due_date: string | null;
	message: string | null;
};

const KUNCI_LISENSI = [
	'v',
	'produk',
	'id',
	'pemegang',
	'jenis',
	'terbit',
	'pembaruan_sampai',
	'berlaku_sampai',
	'perangkat',
	'kunci_mobile',
	'instance_web',
	'website'
] as const;

const KUNCI_DIRECTIVE = [
	'v',
	'produk',
	'license_id',
	'seq',
	'issued_at',
	'action',
	'due_date',
	'message'
] as const;

export const POLA_PRODUK = /^[a-z0-9][a-z0-9-]{1,39}$/;
const POLA_ID = /^[A-Za-z0-9-]{1,40}$/;
export const POLA_KODE_PERANGKAT = /^[WLAM]-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
export const POLA_KODE_INSTANCE = /^S-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
const POLA_ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const MAKS_PERANGKAT = 200;
const MAKS_WEBSITE = 10;
const MAKS_PEMEGANG = 120;
const MAKS_PESAN_DIRECTIVE = 300;

/** PKCS#8 DER untuk kunci Ed25519 = awalan tetap ini + seed 32 byte. */
const AWALAN_PKCS8_ED25519 = Buffer.from('302e020100300506032b657004220420', 'hex');

export function tanggalSah(nilai: unknown): nilai is string {
	if (typeof nilai !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(nilai)) return false;
	const [tahun, bulan, hari] = nilai.split('-').map(Number) as [number, number, number];
	if (bulan < 1 || bulan > 12 || hari < 1) return false;
	const kabisat = (tahun % 4 === 0 && tahun % 100 !== 0) || tahun % 400 === 0;
	const hariPerBulan = [31, kabisat ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
	return hari <= (hariPerBulan[bulan - 1] ?? 0);
}

export function isoUtcSah(nilai: unknown): nilai is string {
	if (typeof nilai !== 'string' || !POLA_ISO_UTC.test(nilai)) return false;
	if (!tanggalSah(nilai.slice(0, 10))) return false;
	const hh = Number(nilai.slice(11, 13));
	const mm = Number(nilai.slice(14, 16));
	const ss = Number(nilai.slice(17, 19));
	return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 && ss >= 0 && ss <= 59;
}

export function normalisasiKodePerangkat(kode: string): string {
	return kode.trim().toUpperCase();
}

export function alamatWebsiteSah(nilai: unknown): nilai is string {
	if (typeof nilai !== 'string' || nilai.length < 4 || nilai.length > 253) return false;
	const label = nilai.split('.');
	if (label.length < 2) return false;
	for (const bagian of label) {
		if (bagian.length < 1 || bagian.length > 63) return false;
		if (!/^[a-z0-9-]+$/.test(bagian)) return false;
		if (bagian.startsWith('-') || bagian.endsWith('-')) return false;
	}
	return /[a-z]/.test(label[label.length - 1] ?? '');
}

/** Lempar Error berbahasa Indonesia bila isi lisensi melanggar aturan format. */
export function validasiLisensi(nilai: unknown): Lisensi {
	if (typeof nilai !== 'object' || nilai === null || Array.isArray(nilai)) {
		throw new Error('Isi lisensi harus berupa objek JSON.');
	}
	const objek = nilai as Record<string, unknown>;
	for (const kunci of Object.keys(objek)) {
		if (!(KUNCI_LISENSI as readonly string[]).includes(kunci)) {
			throw new Error(`Kolom lisensi tidak dikenal: ${kunci}.`);
		}
	}
	if (objek.v !== 1) throw new Error('Versi lisensi tidak didukung.');
	if (typeof objek.produk !== 'string' || !POLA_PRODUK.test(objek.produk)) {
		throw new Error('Kode produk tidak sah.');
	}
	if (typeof objek.id !== 'string' || !POLA_ID.test(objek.id)) {
		throw new Error('ID lisensi tidak sah.');
	}
	const pemegang = objek.pemegang;
	if (
		typeof pemegang !== 'string' ||
		pemegang.trim() !== pemegang ||
		pemegang.length === 0 ||
		[...pemegang].length > MAKS_PEMEGANG ||
		// biome-ignore lint/suspicious/noControlCharactersInRegex: control chars are rejected
		/[\u0000-\u001f\u007f]/.test(pemegang)
	) {
		throw new Error('Nama pemegang lisensi tidak sah.');
	}
	if (typeof objek.jenis !== 'string' || !(JENIS as readonly string[]).includes(objek.jenis)) {
		throw new Error('Jenis lisensi tidak dikenal.');
	}
	if (!tanggalSah(objek.terbit)) throw new Error('Tanggal terbit tidak sah.');
	if (!tanggalSah(objek.pembaruan_sampai)) throw new Error('Tanggal pembaruan_sampai tidak sah.');
	if (objek.pembaruan_sampai < objek.terbit) {
		throw new Error('pembaruan_sampai tidak boleh sebelum tanggal terbit.');
	}
	if (objek.jenis === 'beli_putus') {
		if (objek.berlaku_sampai !== null) {
			throw new Error('Lisensi beli_putus tidak punya berlaku_sampai.');
		}
	} else {
		if (!tanggalSah(objek.berlaku_sampai)) {
			throw new Error('Lisensi sewa wajib punya berlaku_sampai.');
		}
		if (objek.berlaku_sampai < objek.terbit) {
			throw new Error('berlaku_sampai tidak boleh sebelum tanggal terbit.');
		}
	}
	if (!Array.isArray(objek.perangkat) || objek.perangkat.length > MAKS_PERANGKAT) {
		throw new Error(`Daftar perangkat harus berupa array berisi maksimal ${MAKS_PERANGKAT} kode.`);
	}
	const terlihat = new Set<string>();
	for (const kode of objek.perangkat) {
		if (typeof kode !== 'string' || !POLA_KODE_PERANGKAT.test(kode)) {
			throw new Error(`Kode perangkat tidak sah: ${String(kode)}.`);
		}
		if (terlihat.has(kode)) throw new Error(`Kode perangkat ganda: ${kode}.`);
		terlihat.add(kode);
	}
	if (typeof objek.kunci_mobile !== 'boolean') {
		throw new Error('kunci_mobile harus true atau false.');
	}
	if (
		'instance_web' in objek &&
		(typeof objek.instance_web !== 'string' || !POLA_KODE_INSTANCE.test(objek.instance_web))
	) {
		throw new Error('Kode instance Web tidak sah.');
	}
	if ('website' in objek) {
		if (!('instance_web' in objek)) {
			throw new Error('website hanya berlaku bersama instance_web.');
		}
		if (
			!Array.isArray(objek.website) ||
			objek.website.length < 1 ||
			objek.website.length > MAKS_WEBSITE
		) {
			throw new Error(`Daftar website harus berupa array berisi 1-${MAKS_WEBSITE} alamat.`);
		}
		const alamatTerlihat = new Set<string>();
		for (const alamat of objek.website) {
			if (!alamatWebsiteSah(alamat)) {
				throw new Error(`Alamat website tidak sah: ${String(alamat)}.`);
			}
			if (alamatTerlihat.has(alamat)) throw new Error(`Alamat website ganda: ${alamat}.`);
			alamatTerlihat.add(alamat);
		}
	}
	return objek as unknown as Lisensi;
}

/** Susun objek dengan urutan kunci tetap supaya teks lisensi mudah dibandingkan. */
function urutkan(lisensi: Lisensi): Lisensi {
	return {
		v: lisensi.v,
		produk: lisensi.produk,
		id: lisensi.id,
		pemegang: lisensi.pemegang,
		jenis: lisensi.jenis,
		terbit: lisensi.terbit,
		pembaruan_sampai: lisensi.pembaruan_sampai,
		berlaku_sampai: lisensi.berlaku_sampai,
		perangkat: lisensi.perangkat,
		kunci_mobile: lisensi.kunci_mobile,
		...(lisensi.instance_web === undefined ? {} : { instance_web: lisensi.instance_web }),
		...(lisensi.website === undefined ? {} : { website: lisensi.website })
	};
}

export function tandaTangani(lisensi: Lisensi, kunciPrivat: crypto.KeyObject): string {
	const sah = validasiLisensi(urutkan(lisensi));
	const payload = Buffer.from(JSON.stringify(sah), 'utf8').toString('base64url');
	const masukan = `${PREFIX}.${payload}`;
	const tandaTangan = crypto.sign(null, Buffer.from(masukan, 'utf8'), kunciPrivat);
	return `${masukan}.${tandaTangan.toString('base64url')}`;
}

export function rapikanTeks(teks: string): string {
	return teks.replace(/\s+/g, '');
}

export function hashLisensi(teks: string): string {
	return crypto.createHash('sha256').update(rapikanTeks(teks), 'utf8').digest('hex');
}

export function intipPayload(teks: string): Record<string, unknown> {
	const bagian = rapikanTeks(teks).split('.');
	if (bagian.length !== 3 || bagian[0] !== PREFIX) {
		throw new Error('Teks bukan lisensi LIS1.');
	}
	return JSON.parse(Buffer.from(bagian[1] ?? '', 'base64url').toString('utf8'));
}

export function periksaLisensi(teks: string, publicKeyHexStr: string): Lisensi {
	const bagian = rapikanTeks(teks).split('.');
	if (bagian.length !== 3 || bagian[0] !== PREFIX) {
		throw new Error('Teks bukan lisensi LIS1.');
	}
	const [awalan, payload, tandaTangan] = bagian as [string, string, string];
	const kunciPublik = kunciPublikDariHex(publicKeyHexStr);
	const sah = crypto.verify(
		null,
		Buffer.from(`${awalan}.${payload}`, 'utf8'),
		kunciPublik,
		Buffer.from(tandaTangan, 'base64url')
	);
	if (!sah) throw new Error('Tanda tangan lisensi tidak cocok.');
	return validasiLisensi(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
}

export function validasiDirective(nilai: unknown): Directive {
	if (typeof nilai !== 'object' || nilai === null || Array.isArray(nilai)) {
		throw new Error('Isi directive harus berupa objek JSON.');
	}
	const objek = nilai as Record<string, unknown>;
	for (const kunci of Object.keys(objek)) {
		if (!(KUNCI_DIRECTIVE as readonly string[]).includes(kunci)) {
			throw new Error(`Kolom directive tidak dikenal: ${kunci}.`);
		}
	}
	if (objek.v !== 1) throw new Error('Versi directive tidak didukung.');
	if (typeof objek.produk !== 'string' || !POLA_PRODUK.test(objek.produk)) {
		throw new Error('Kode produk directive tidak sah.');
	}
	if (typeof objek.license_id !== 'string' || !POLA_ID.test(objek.license_id)) {
		throw new Error('ID lisensi directive tidak sah.');
	}
	if (typeof objek.seq !== 'number' || !Number.isInteger(objek.seq) || objek.seq < 1) {
		throw new Error('Nomor urut (seq) directive harus bilangan bulat minimal 1.');
	}
	if (!isoUtcSah(objek.issued_at)) {
		throw new Error('Timestamp issued_at directive harus berformat ISO UTC YYYY-MM-DDTHH:MM:SSZ.');
	}
	if (
		typeof objek.action !== 'string' ||
		!(AKSI_DIRECTIVE as readonly string[]).includes(objek.action)
	) {
		throw new Error('Aksi directive tidak dikenal.');
	}
	if (objek.due_date !== null && !tanggalSah(objek.due_date)) {
		throw new Error('Tanggal due_date directive tidak sah.');
	}
	if (objek.message !== null) {
		const pesan = objek.message;
		if (
			typeof pesan !== 'string' ||
			pesan.trim() !== pesan ||
			pesan.length === 0 ||
			[...pesan].length > MAKS_PESAN_DIRECTIVE ||
			// biome-ignore lint/suspicious/noControlCharactersInRegex: control chars are rejected
			/[\u0000-\u001f\u007f]/.test(pesan)
		) {
			throw new Error('Pesan directive tidak sah.');
		}
	}
	return objek as unknown as Directive;
}

function urutkanDirective(directive: Directive): Directive {
	return {
		v: directive.v,
		produk: directive.produk,
		license_id: directive.license_id,
		seq: directive.seq,
		issued_at: directive.issued_at,
		action: directive.action,
		due_date: directive.due_date,
		message: directive.message
	};
}

export function tandaTanganiDirective(directive: Directive, kunciPrivat: crypto.KeyObject): string {
	const sah = validasiDirective(urutkanDirective(directive));
	const payload = Buffer.from(JSON.stringify(sah), 'utf8').toString('base64url');
	const masukan = `${PREFIX_DIRECTIVE}.${payload}`;
	const tandaTangan = crypto.sign(null, Buffer.from(masukan, 'utf8'), kunciPrivat);
	return `${masukan}.${tandaTangan.toString('base64url')}`;
}

export function intipDirective(teks: string): Record<string, unknown> {
	const bagian = rapikanTeks(teks).split('.');
	if (bagian.length !== 3 || bagian[0] !== PREFIX_DIRECTIVE) {
		throw new Error('Teks bukan directive LDIR1.');
	}
	return JSON.parse(Buffer.from(bagian[1] ?? '', 'base64url').toString('utf8'));
}

export function periksaDirective(teks: string, publicKeyHexStr: string): Directive {
	const bagian = rapikanTeks(teks).split('.');
	if (bagian.length !== 3 || bagian[0] !== PREFIX_DIRECTIVE) {
		throw new Error('Teks bukan directive LDIR1.');
	}
	const [awalan, payload, tandaTangan] = bagian as [string, string, string];
	const kunciPublik = kunciPublikDariHex(publicKeyHexStr);
	const sah = crypto.verify(
		null,
		Buffer.from(`${awalan}.${payload}`, 'utf8'),
		kunciPublik,
		Buffer.from(tandaTangan, 'base64url')
	);
	if (!sah) throw new Error('Tanda tangan directive tidak cocok.');
	return validasiDirective(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
}

export function kunciPrivatDariSeed(seed: Buffer): crypto.KeyObject {
	if (seed.length !== 32) throw new Error('Seed Ed25519 harus 32 byte.');
	return crypto.createPrivateKey({
		key: Buffer.concat([AWALAN_PKCS8_ED25519, seed]),
		format: 'der',
		type: 'pkcs8'
	});
}

export function publicKeyHex(kunci: crypto.KeyObject): string {
	const publik = kunci.type === 'private' ? crypto.createPublicKey(kunci) : kunci;
	return publik.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
}

export function kunciPublikDariHex(hex: string): crypto.KeyObject {
	if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('Public key harus 64 karakter hex.');
	return crypto.createPublicKey({
		key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(hex, 'hex')]),
		format: 'der',
		type: 'spki'
	});
}

export function hariIniWib(): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

export function akhirSewa(terbit: string, hari: number): string {
	if (!Number.isInteger(hari) || hari < 1 || hari > 3650) {
		throw new Error('Jumlah hari sewa harus bilangan bulat 1-3650.');
	}
	return tambahHari(terbit, hari - 1);
}

export function tambahHari(tanggal: string, hari: number): string {
	const [y, m, d] = tanggal.split('-').map(Number) as [number, number, number];
	return new Date(Date.UTC(y, m - 1, d + hari)).toISOString().slice(0, 10);
}

const lebihAkhir = (a: string, b: string) => (a > b ? a : b);

export type Perpanjangan = {
	hari?: number;
	berlakuSampai?: string;
	hariIni: string;
	tambahPerangkat?: string[];
	instanceWeb?: string;
	tambahWebsite?: string[];
	id: string;
};

export function rencanaPerpanjangan(lama: Lisensi, opsi: Perpanjangan): Lisensi {
	if (opsi.hari !== undefined && opsi.berlakuSampai !== undefined) {
		throw new Error('Pakai salah satu: --hari ATAU --berlaku-sampai.');
	}
	const perangkat = [...lama.perangkat];
	for (const kode of (opsi.tambahPerangkat ?? []).map(normalisasiKodePerangkat)) {
		if (!perangkat.includes(kode)) perangkat.push(kode);
	}
	const instanceWeb = opsi.instanceWeb
		? normalisasiKodePerangkat(opsi.instanceWeb)
		: lama.instance_web;
	const website = [...(lama.website ?? [])];
	for (const alamat of (opsi.tambahWebsite ?? []).map((nilai) => nilai.trim().toLowerCase())) {
		if (alamat && !website.includes(alamat)) website.push(alamat);
	}
	const dasar = {
		...lama,
		id: opsi.id,
		terbit: opsi.hariIni,
		perangkat,
		...(instanceWeb === undefined ? {} : { instance_web: instanceWeb }),
		...(website.length === 0 ? {} : { website })
	};

	if (opsi.hari === undefined && opsi.berlakuSampai === undefined) {
		const berubah =
			perangkat.length !== lama.perangkat.length ||
			instanceWeb !== lama.instance_web ||
			website.length !== (lama.website ?? []).length;
		if (!berubah) {
			throw new Error(
				'Tidak ada yang berubah. Pakai --hari, --berlaku-sampai, --tambah-perangkat, --instance-web, atau --tambah-website.'
			);
		}
		return validasiLisensi(dasar);
	}

	if (lama.jenis === 'beli_putus') {
		if (opsi.hari === undefined) {
			throw new Error(
				'Lisensi beli_putus tidak punya berlaku_sampai; pakai --hari untuk paket pembaruan.'
			);
		}
		const mulai = lebihAkhir(tambahHari(lama.pembaruan_sampai, 1), opsi.hariIni);
		return validasiLisensi({ ...dasar, pembaruan_sampai: akhirSewa(mulai, opsi.hari) });
	}

	const akhirLama = lama.berlaku_sampai as string;
	const mulai = lebihAkhir(tambahHari(akhirLama, 1), opsi.hariIni);
	const berlakuSampai =
		opsi.hari !== undefined ? akhirSewa(mulai, opsi.hari) : (opsi.berlakuSampai as string);
	if (berlakuSampai <= akhirLama) {
		throw new Error(
			`Tanggal baru ${berlakuSampai} tidak memperpanjang sewa (berakhir ${akhirLama}).`
		);
	}
	const pembaruanSampai = [
		lama.pembaruan_sampai,
		tambahTahun(opsi.hariIni, 1),
		berlakuSampai
	].reduce(lebihAkhir);
	return validasiLisensi({
		...dasar,
		berlaku_sampai: berlakuSampai,
		pembaruan_sampai: pembaruanSampai
	});
}

export function tambahTahun(tanggal: string, tahun: number): string {
	const [y, m, d] = tanggal.split('-') as [string, string, string];
	let hasil = `${String(Number(y) + tahun).padStart(4, '0')}-${m}-${d}`;
	if (!tanggalSah(hasil)) hasil = `${String(Number(y) + tahun).padStart(4, '0')}-${m}-28`;
	return hasil;
}
