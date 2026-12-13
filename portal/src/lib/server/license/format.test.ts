import crypto from 'node:crypto';
import { describe, expect, test } from 'vitest';
import {
	akhirSewa,
	alamatWebsiteSah,
	type Directive,
	hashLisensi,
	kunciPrivatDariSeed,
	type Lisensi,
	periksaDirective,
	periksaLisensi,
	publicKeyHex,
	rencanaPerpanjangan,
	tambahTahun,
	tandaTangani,
	tandaTanganiDirective,
	tanggalSah
} from './format';

const KUNCI_UJI = kunciPrivatDariSeed(Buffer.alloc(32, 1));
const PUBLIC_UJI = '8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c';

const ISI_V1: Lisensi = {
	v: 1,
	produk: 'kos-absensi',
	id: 'LIS-2026-0001',
	pemegang: 'SPPG Uji Vektor',
	jenis: 'sewa',
	terbit: '2026-09-23',
	pembaruan_sampai: '2027-09-23',
	berlaku_sampai: '2027-09-23',
	perangkat: ['W-1A2B-3C4D-5E6F-7A8B'],
	kunci_mobile: false
};
const VEKTOR_V1 =
	'LIS1.eyJ2IjoxLCJwcm9kdWsiOiJrb3MtYWJzZW5zaSIsImlkIjoiTElTLTIwMjYtMDAwMSIsInBlbWVnYW5nIjoiU1BQRyBVamkgVmVrdG9yIiwiamVuaXMiOiJzZXdhIiwidGVyYml0IjoiMjAyNi0wOS0yMyIsInBlbWJhcnVhbl9zYW1wYWkiOiIyMDI3LTA5LTIzIiwiYmVybGFrdV9zYW1wYWkiOiIyMDI3LTA5LTIzIiwicGVyYW5na2F0IjpbIlctMUEyQi0zQzRELTVFNkYtN0E4QiJdLCJrdW5jaV9tb2JpbGUiOmZhbHNlfQ.mZd_W7LOv0CTY3GS9PjkRpLObWV7znUwvhBkYBorZJttYTlSAxSdiIjGsNkgmlinP8iXiTVXJ0G81WSqS_WCAQ';

const ISI_V2: Lisensi = {
	v: 1,
	produk: 'kos-absensi',
	id: 'LIS-2026-0002',
	pemegang: 'SPPG Nusantara — Cabang Timur',
	jenis: 'beli_putus',
	terbit: '2026-09-23',
	pembaruan_sampai: '2027-09-23',
	berlaku_sampai: null,
	perangkat: [],
	kunci_mobile: false
};
const VEKTOR_V2 =
	'LIS1.eyJ2IjoxLCJwcm9kdWsiOiJrb3MtYWJzZW5zaSIsImlkIjoiTElTLTIwMjYtMDAwMiIsInBlbWVnYW5nIjoiU1BQRyBOdXNhbnRhcmEg4oCUIENhYmFuZyBUaW11ciIsImplbmlzIjoiYmVsaV9wdXR1cyIsInRlcmJpdCI6IjIwMjYtMDktMjMiLCJwZW1iYXJ1YW5fc2FtcGFpIjoiMjAyNy0wOS0yMyIsImJlcmxha3Vfc2FtcGFpIjpudWxsLCJwZXJhbmdrYXQiOltdLCJrdW5jaV9tb2JpbGUiOmZhbHNlfQ.SJNWqONTGK2IoCbHUtvTNO3meDdRHqtjc-TJx3s1hTbVp1zTPlLQOITVKO5b20uH1o81MnTeL4KC5RLD5SjMCQ';

const ISI_V3: Lisensi = {
	v: 1,
	produk: 'kos-absensi',
	id: 'LIS-2026-0003',
	pemegang: 'SMK Uji Web',
	jenis: 'beli_putus',
	terbit: '2026-10-01',
	pembaruan_sampai: '2027-10-01',
	berlaku_sampai: null,
	perangkat: [],
	kunci_mobile: false,
	instance_web: 'S-4C1D-88AA-02F3-7B19',
	website: ['absensi.smk-uji.sch.id']
};
const VEKTOR_V3 =
	'LIS1.eyJ2IjoxLCJwcm9kdWsiOiJrb3MtYWJzZW5zaSIsImlkIjoiTElTLTIwMjYtMDAwMyIsInBlbWVnYW5nIjoiU01LIFVqaSBXZWIiLCJqZW5pcyI6ImJlbGlfcHV0dXMiLCJ0ZXJiaXQiOiIyMDI2LTEwLTAxIiwicGVtYmFydWFuX3NhbXBhaSI6IjIwMjctMTAtMDEiLCJiZXJsYWt1X3NhbXBhaSI6bnVsbCwicGVyYW5na2F0IjpbXSwia3VuY2lfbW9iaWxlIjpmYWxzZSwiaW5zdGFuY2Vfd2ViIjoiUy00QzFELTg4QUEtMDJGMy03QjE5Iiwid2Vic2l0ZSI6WyJhYnNlbnNpLnNtay11amkuc2NoLmlkIl19.yQHXDd8mv3E5n-hVioCL1lsLo-hkRZMlu8ZwPFoIyUNUw3rhvSMQznjxw18pc7glNk4FRfjMwylsg30rDrkbAw';

function payloadMentah(isi: Record<string, unknown>) {
	return Buffer.from(JSON.stringify(isi), 'utf8').toString('base64url');
}

describe('vektor kembar LIS1', () => {
	test('public key uji', () => {
		expect(publicKeyHex(KUNCI_UJI)).toBe(PUBLIC_UJI);
	});

	test('tanda tangan deterministik', () => {
		expect(tandaTangani(ISI_V1, KUNCI_UJI)).toBe(VEKTOR_V1);
		expect(tandaTangani(ISI_V2, KUNCI_UJI)).toBe(VEKTOR_V2);
		expect(tandaTangani(ISI_V3, KUNCI_UJI)).toBe(VEKTOR_V3);
	});

	test('vektor terverifikasi dan terbaca utuh', () => {
		expect(periksaLisensi(VEKTOR_V1, PUBLIC_UJI)).toEqual(ISI_V1);
		expect(periksaLisensi(VEKTOR_V2, PUBLIC_UJI)).toEqual(ISI_V2);
		expect(periksaLisensi(VEKTOR_V3, PUBLIC_UJI)).toEqual(ISI_V3);
	});

	test('spasi dan baris baru dibuang saat verifikasi dan hash', () => {
		const terpotong = `  ${VEKTOR_V1.slice(0, 120)}\r\n${VEKTOR_V1.slice(120, 200)} \t${VEKTOR_V1.slice(200)}\n`;
		expect(periksaLisensi(terpotong, PUBLIC_UJI)).toEqual(ISI_V1);
		expect(hashLisensi(terpotong)).toBe(hashLisensi(VEKTOR_V1));
	});

	test('kolom tidak dikenal ditolak walau tanda tangan sah', () => {
		const masukan = `LIS1.${payloadMentah({ ...ISI_V1, maks_perangkat: 99 })}`;
		const sig = crypto.sign(null, Buffer.from(masukan), KUNCI_UJI).toString('base64url');
		expect(() => periksaLisensi(`${masukan}.${sig}`, PUBLIC_UJI)).toThrow('tidak dikenal');
	});

	test('validasi tanggal, website, dan perpanjangan', () => {
		expect(tanggalSah('2028-02-29')).toBe(true);
		expect(tanggalSah('2027-02-29')).toBe(false);
		expect(alamatWebsiteSah('absensi.smk-uji.sch.id')).toBe(true);
		expect(alamatWebsiteSah('192.168.1.10')).toBe(false);
		expect(akhirSewa('2026-09-24', 30)).toBe('2026-10-23');
		expect(tambahTahun('2028-02-29', 1)).toBe('2029-02-28');

		const diperpanjang = rencanaPerpanjangan(ISI_V1, {
			hari: 30,
			hariIni: '2027-09-01',
			id: 'LIS-2027-0001'
		});
		expect(diperpanjang.berlaku_sampai).toBe('2027-10-23');
	});
});

describe('directive LDIR1', () => {
	const baseDir: Directive = {
		v: 1,
		produk: 'kos-absensi',
		license_id: 'LIS-2026-0039',
		seq: 3,
		issued_at: '2026-12-13T08:00:00Z',
		action: 'warning',
		due_date: '2026-12-20',
		message: 'Tagihan perpanjangan jatuh tempo 20 Des 2026.'
	};

	test('tanda tangan dan verifikasi seluruh aksi LDIR1', () => {
		for (const action of ['ok', 'warning', 'suspended', 'revoked'] as const) {
			const dir: Directive = {
				...baseDir,
				action,
				due_date: action === 'ok' ? null : '2026-12-20',
				message: action === 'ok' ? null : baseDir.message
			};
			const teks = tandaTanganiDirective(dir, KUNCI_UJI);
			expect(teks.startsWith('LDIR1.')).toBe(true);
			expect(periksaDirective(teks, PUBLIC_UJI)).toEqual(dir);
		}
	});

	test('menolak tampering, kolom tak dikenal, dan seq invalid', () => {
		const teks = tandaTanganiDirective(baseDir, KUNCI_UJI);
		const [a, p, s] = teks.split('.') as [string, string, string];
		const tampered = `${a}.${p.slice(0, -2)}${p.endsWith('Q') ? 'R' : 'Q'}${p.slice(-1)}.${s}`;
		expect(() => periksaDirective(tampered, PUBLIC_UJI)).toThrow('Tanda tangan directive');

		expect(() =>
			tandaTanganiDirective({ ...baseDir, seq: 0 }, KUNCI_UJI)
		).toThrow('seq');

		const masukan = `LDIR1.${payloadMentah({ ...baseDir, extra: true })}`;
		const sig = crypto.sign(null, Buffer.from(masukan), KUNCI_UJI).toString('base64url');
		expect(() => periksaDirective(`${masukan}.${sig}`, PUBLIC_UJI)).toThrow('tidak dikenal');
	});
});
