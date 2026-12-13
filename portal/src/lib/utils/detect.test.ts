import { describe, expect, test } from 'vitest';
import {
	buatLinkWa,
	deteksiClipboardTeks,
	isiTemplateWa,
	normalisasiWa,
	slugPemegang
} from './detect';

describe('utilitas WA, slug, dan deteksi clipboard', () => {
	test('normalisasi nomor WA dan buatLinkWa', () => {
		expect(normalisasiWa('0812-3456-7890')).toBe('6281234567890');
		expect(normalisasiWa('+62 812 3456 7890')).toBe('6281234567890');
		expect(normalisasiWa('81234567890')).toBe('6281234567890');
		expect(buatLinkWa('081234567890', 'Halo')).toContain('https://wa.me/6281234567890?text=Halo');
		expect(buatLinkWa('123', 'Halo')).toBeNull();
	});

	test('isiTemplateWa dan slugPemegang', () => {
		const teks = isiTemplateWa('Halo {pic} ({instansi}) - {kode_lisensi}', {
			pic: 'Budi',
			instansi: 'SMK 1',
			kode_lisensi: 'LIS-2026-0040'
		});
		expect(teks).toBe('Halo Budi (SMK 1) - LIS-2026-0040');
		expect(slugPemegang('SPPG Teluk Nangka 2')).toBe('sppg-teluk-nangka-2');
	});

	test('deteksiClipboardTeks mengenali perangkat, server, domain, dan token LIS1/LDIR1', () => {
		const det = deteksiClipboardTeks(
			'W-1A2B-3C4D-5E6F-7A8B\nA-9999-8888-7777-6666\nS-4C1D-88AA-02F3-7B19\nhttps://absensi.smkn1.sch.id/login\n192.168.1.10'
		);
		expect(det.deviceCodes).toEqual(['W-1A2B-3C4D-5E6F-7A8B', 'A-9999-8888-7777-6666']);
		expect(det.instanceWeb).toBe('S-4C1D-88AA-02F3-7B19');
		expect(det.websites).toEqual(['absensi.smkn1.sch.id']);
		expect(det.unknownTokens).toEqual(['192.168.1.10']);

		const tok = deteksiClipboardTeks('  LIS1.abc.\ndef  ');
		expect(tok.licenseToken).toBe('LIS1.abc.def');
	});
});
