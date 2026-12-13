import { describe, expect, test } from 'vitest';
import {
	bukaUnlockToken,
	bungkusUnlockToken
} from './unlock';
import {
	buatPasanganKunciEd25519,
	bukaPemTerenkripsi,
	dekripsiKunciPrivat,
	eksporPemTerenkripsi,
	enkripsiKunciPrivat
} from './vault';
import { publicKeyHex } from './format';

const TEST_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_PASS = 'passphrase-kuat-sekali-2026';

describe('vault kunci Ed25519 AES-256-GCM', () => {
	test('enkripsi dan dekripsi roundtrip serta verifikasi public key', () => {
		const { kunciPrivat, publicKey } = buatPasanganKunciEd25519();
		const encrypted = enkripsiKunciPrivat(kunciPrivat, TEST_PASS, TEST_MASTER_KEY);
		const decrypted = dekripsiKunciPrivat(encrypted, TEST_PASS, publicKey, TEST_MASTER_KEY);
		expect(publicKeyHex(decrypted)).toBe(publicKey);
	});

	test('menolak passphrase salah, master key salah, dan public key salah', () => {
		const { kunciPrivat, publicKey } = buatPasanganKunciEd25519();
		const encrypted = enkripsiKunciPrivat(kunciPrivat, TEST_PASS, TEST_MASTER_KEY);

		expect(() =>
			dekripsiKunciPrivat(encrypted, 'passphrase-salah-12345', publicKey, TEST_MASTER_KEY)
		).toThrow();
		expect(() =>
			dekripsiKunciPrivat(
				encrypted,
				TEST_PASS,
				publicKey,
				'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff'
			)
		).toThrow();
		expect(() =>
			dekripsiKunciPrivat(
				encrypted,
				TEST_PASS,
				'0'.repeat(64),
				TEST_MASTER_KEY
			)
		).toThrow('tidak cocok');
	});

	test('roundtrip ekspor dan impor PEM terenkripsi legacy', () => {
		const { kunciPrivat, publicKey } = buatPasanganKunciEd25519();
		const pem = eksporPemTerenkripsi(kunciPrivat, TEST_PASS);
		const opened = bukaPemTerenkripsi(pem, TEST_PASS, publicKey);
		expect(publicKeyHex(opened)).toBe(publicKey);
		expect(() => bukaPemTerenkripsi(pem, 'salah-passphrase', publicKey)).toThrow();
	});
});

describe('signing unlock token stateless', () => {
	test('wrap dan unwrap sesuai session ID dan kedaluwarsa', () => {
		const { token } = bungkusUnlockToken('sess-123', TEST_PASS, 900, TEST_MASTER_KEY);
		const opened = bukaUnlockToken(token, 'sess-123', TEST_MASTER_KEY);
		expect(opened?.passphrase).toBe(TEST_PASS);

		// Session ID berbeda (AAD mismatch) wajib ditolak
		expect(bukaUnlockToken(token, 'sess-lain', TEST_MASTER_KEY)).toBeNull();

		// Token kedaluwarsa ditolak
		const expired = bungkusUnlockToken('sess-123', TEST_PASS, -1, TEST_MASTER_KEY);
		expect(bukaUnlockToken(expired.token, 'sess-123', TEST_MASTER_KEY)).toBeNull();
	});
});
