export const KATEGORI_KLIEN = [
	'Sekolah',
	'Yayasan',
	'Perusahaan',
	'SPPG',
	'Internal',
	'Lainnya'
] as const;

export const STATUS_LANGGANAN = [
	'prospek',
	'trial',
	'aktif',
	'akan_habis',
	'menunggak',
	'suspended',
	'nonaktif'
] as const;

const POLA_PERANGKAT = /^[WLAM]-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
const POLA_INSTANCE = /^S-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;

export function formatRupiah(amount: number): string {
	const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
	return `Rp ${rounded.toLocaleString('id-ID')}`;
}

export function normalisasiWa(raw: string): string {
	const digits = raw.replace(/\D+/g, '');
	if (!digits) return '';
	if (digits.startsWith('08')) return `628${digits.slice(2)}`;
	if (digits.startsWith('8')) return `628${digits.slice(1)}`;
	if (digits.startsWith('0')) return `62${digits.slice(1)}`;
	return digits;
}

export function buatLinkWa(picWa: string | null | undefined, pesan: string): string | null {
	const wa = normalisasiWa(picWa ?? '');
	if (wa.length < 10) return null;
	return `https://wa.me/${wa}?text=${encodeURIComponent(pesan)}`;
}

export function isiTemplateWa(template: string, vars: Record<string, string>): string {
	let result = template;
	for (const [key, val] of Object.entries(vars)) {
		result = result.replaceAll(`{${key}}`, val);
	}
	return result;
}

export function slugPemegang(pemegang: string): string {
	return (
		pemegang
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '') || 'lisensi'
	);
}

export function alamatWebsiteSahClient(nilai: string): boolean {
	if (nilai.length < 4 || nilai.length > 253) return false;
	const label = nilai.split('.');
	if (label.length < 2) return false;
	for (const bagian of label) {
		if (bagian.length < 1 || bagian.length > 63) return false;
		if (!/^[a-z0-9-]+$/.test(bagian)) return false;
		if (bagian.startsWith('-') || bagian.endsWith('-')) return false;
	}
	return /[a-z]/.test(label[label.length - 1] ?? '');
}

export type ClipboardDetectionResult = {
	licenseToken: string | null;
	deviceCodes: string[];
	instanceWeb: string | null;
	websites: string[];
	unknownTokens: string[];
};

export function deteksiClipboardTeks(raw: string): ClipboardDetectionResult {
	const trimmed = raw.trim();
	const compact = trimmed.replace(/\s+/g, '');

	if (
		(compact.startsWith('LIS1.') || compact.startsWith('LDIR1.')) &&
		compact.split('.').length === 3
	) {
		return {
			licenseToken: compact,
			deviceCodes: [],
			instanceWeb: null,
			websites: [],
			unknownTokens: []
		};
	}

	const tokens = trimmed
		.split(/[\s,;|\r\n]+/)
		.map((t) => t.trim())
		.filter(Boolean);

	const deviceCodes: string[] = [];
	let instanceWeb: string | null = null;
	const websites: string[] = [];
	const unknownTokens: string[] = [];

	for (const token of tokens) {
		const upper = token.toUpperCase();
		if (POLA_PERANGKAT.test(upper)) {
			if (!deviceCodes.includes(upper)) deviceCodes.push(upper);
			continue;
		}
		if (POLA_INSTANCE.test(upper)) {
			instanceWeb = upper;
			continue;
		}

		// Bersihkan skema http(s)://, path, atau port jika user menempel URL lengkap
		const cleanedHost = token
			.toLowerCase()
			.replace(/^https?:\/\//, '')
			.split('/')[0]
			?.split(':')[0]
			?.trim() ?? '';

		if (alamatWebsiteSahClient(cleanedHost)) {
			if (!websites.includes(cleanedHost)) websites.push(cleanedHost);
			continue;
		}

		unknownTokens.push(token);
	}

	return {
		licenseToken: null,
		deviceCodes,
		instanceWeb,
		websites,
		unknownTokens
	};
}
