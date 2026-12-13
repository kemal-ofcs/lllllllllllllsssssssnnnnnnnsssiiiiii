import crypto from 'node:crypto';
import { publicKeyHex } from './format';

export const MIN_PASSPHRASE = 12;

export type EncryptedKeyRecord = {
	encryptedPrivateKey: string;
	keySalt: string;
	keyIv: string;
	keyTag: string;
};

export function ambilMasterKey(override?: string): string {
	const key = (override ?? process.env.SERVER_MASTER_KEY ?? '').trim();
	if (key.length < 32) {
		throw new Error(
			'SERVER_MASTER_KEY belum dikonfigurasi atau kurang dari 32 karakter.'
		);
	}
	return key;
}

function deriveVaultKey(passphrase: string, masterKey: string, salt: Buffer): Buffer {
	return crypto.scryptSync(`${passphrase}:${masterKey}`, salt, 32, {
		N: 16384,
		r: 8,
		p: 1
	});
}

export function validasiPassphraseSigning(passphrase: string): void {
	if (passphrase.length < MIN_PASSPHRASE) {
		throw new Error(`Passphrase signing minimal ${MIN_PASSPHRASE} karakter.`);
	}
}

export function enkripsiKunciPrivat(
	kunciPrivat: crypto.KeyObject,
	passphrase: string,
	masterKeyOverride?: string
): EncryptedKeyRecord {
	validasiPassphraseSigning(passphrase);
	const masterKey = ambilMasterKey(masterKeyOverride);
	const pkcs8Der = kunciPrivat.export({ format: 'der', type: 'pkcs8' });
	const salt = crypto.randomBytes(16);
	const iv = crypto.randomBytes(12);
	const key = deriveVaultKey(passphrase, masterKey, salt);

	const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
	const encrypted = Buffer.concat([cipher.update(pkcs8Der), cipher.final()]);
	const tag = cipher.getAuthTag();

	return {
		encryptedPrivateKey: encrypted.toString('base64'),
		keySalt: salt.toString('base64'),
		keyIv: iv.toString('base64'),
		keyTag: tag.toString('base64')
	};
}

export function dekripsiKunciPrivat(
	record: EncryptedKeyRecord,
	passphrase: string,
	expectedPublicKeyHex: string,
	masterKeyOverride?: string
): crypto.KeyObject {
	const masterKey = ambilMasterKey(masterKeyOverride);
	const salt = Buffer.from(record.keySalt, 'base64');
	const iv = Buffer.from(record.keyIv, 'base64');
	const tag = Buffer.from(record.keyTag, 'base64');
	const ciphertext = Buffer.from(record.encryptedPrivateKey, 'base64');
	const key = deriveVaultKey(passphrase, masterKey, salt);

	let der: Buffer;
	try {
		const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
		decipher.setAuthTag(tag);
		der = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
	} catch {
		throw new Error('Passphrase signing salah atau kunci terenkripsi rusak.');
	}

	const kunci = crypto.createPrivateKey({
		key: der,
		format: 'der',
		type: 'pkcs8'
	});
	if (publicKeyHex(kunci) !== expectedPublicKeyHex) {
		throw new Error('Private key hasil dekripsi tidak cocok dengan public key produk terdaftar.');
	}
	return kunci;
}

export function buatPasanganKunciEd25519(): {
	kunciPrivat: crypto.KeyObject;
	publicKey: string;
} {
	const { privateKey } = crypto.generateKeyPairSync('ed25519');
	return {
		kunciPrivat: privateKey,
		publicKey: publicKeyHex(privateKey)
	};
}

export function eksporPemTerenkripsi(
	kunciPrivat: crypto.KeyObject,
	passphrase: string
): string {
	validasiPassphraseSigning(passphrase);
	return kunciPrivat.export({
		format: 'pem',
		type: 'pkcs8',
		cipher: 'aes-256-cbc',
		passphrase
	}) as string;
}

export function bukaPemTerenkripsi(
	pemText: string,
	passphrase: string,
	expectedPublicKeyHex?: string
): crypto.KeyObject {
	let kunci: crypto.KeyObject;
	try {
		kunci = crypto.createPrivateKey({
			key: pemText,
			format: 'pem',
			passphrase
		});
	} catch {
		throw new Error('Passphrase berkas .pem salah atau format berkas rusak.');
	}
	if (expectedPublicKeyHex && publicKeyHex(kunci) !== expectedPublicKeyHex) {
		throw new Error('Private key pada berkas .pem tidak cocok dengan public key produk ini.');
	}
	return kunci;
}
