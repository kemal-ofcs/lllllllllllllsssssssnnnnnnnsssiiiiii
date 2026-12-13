import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { catatAudit } from '$lib/server/auth/audit';
import { POLA_PRODUK } from '$lib/server/license/format';
import {
	readSigningUnlockStatus,
	setSigningUnlockCookie,
	verifikasiPassphraseTerhadapVault
} from '$lib/server/license/unlock';
import {
	buatPasanganKunciEd25519,
	bukaPemTerenkripsi,
	eksporPemTerenkripsi,
	enkripsiKunciPrivat,
	MIN_PASSPHRASE
} from '$lib/server/license/vault';

export const load: PageServerLoad = async ({ locals }) => {
	const db = await getDb();
	const res = await db.execute(
		`SELECT p.code, p.name, p.public_key_hex, p.created_at,
		        CASE WHEN p.encrypted_private_key IS NOT NULL THEN 1 ELSE 0 END AS has_key,
		        (SELECT COUNT(*) FROM client_subscriptions s WHERE s.product_code = p.code) AS sub_count,
		        (SELECT COUNT(*) FROM licenses l WHERE l.product_code = p.code) AS lic_count
		 FROM products p
		 ORDER BY p.code ASC`
	);

	return {
		signingUnlocked: locals.signingUnlocked,
		products: res.rows.map((r) => ({
			code: String(r.code),
			name: String(r.name),
			publicKeyHex: String(r.public_key_hex),
			createdAt: String(r.created_at),
			hasKey: Number(r.has_key) === 1,
			subCount: Number(r.sub_count ?? 0),
			licCount: Number(r.lic_count ?? 0)
		}))
	};
};

export const actions: Actions = {
	createProduct: async ({ request, locals, cookies, url }) => {
		if (!locals.user || !locals.session) return fail(401, { createError: 'Sesi tidak sah.' });

		const db = await getDb();
		const form = await request.formData();
		const code = String(form.get('code') ?? '').trim().toLowerCase();
		const name = String(form.get('name') ?? '').trim();
		const inputPassphrase = String(form.get('passphrase') ?? '');
		const unlockStatus = readSigningUnlockStatus(cookies, locals.session.id);
		const passphrase = inputPassphrase || unlockStatus.passphrase || '';

		if (!POLA_PRODUK.test(code)) {
			return fail(400, {
				createError: 'Kode produk harus huruf kecil/angka/tanda hubung (contoh: kos-kasir).',
				code,
				name
			});
		}
		if (name.length < 2) {
			return fail(400, { createError: 'Nama produk minimal 2 karakter.', code, name });
		}
		if (passphrase.length < MIN_PASSPHRASE) {
			return fail(400, {
				createError: `Passphrase signing minimal ${MIN_PASSPHRASE} karakter (atau buka sesi signing terlebih dahulu).`,
				code,
				name
			});
		}

		const exists = await db.execute({
			sql: `SELECT code FROM products WHERE code = ?`,
			args: [code]
		});
		if (exists.rows[0]) {
			return fail(400, {
				createError: `Produk "${code}" sudah terdaftar. Pembuatan ulang ditolak untuk melindungi lisensi beredar.`,
				code,
				name
			});
		}

		try {
			await verifikasiPassphraseTerhadapVault(db, passphrase);
		} catch (err) {
			return fail(400, {
				createError: err instanceof Error ? err.message : 'Passphrase tidak cocok dengan vault.',
				code,
				name
			});
		}

		const { kunciPrivat, publicKey } = buatPasanganKunciEd25519();
		const encrypted = enkripsiKunciPrivat(kunciPrivat, passphrase);
		const pemBackup = eksporPemTerenkripsi(kunciPrivat, passphrase);
		const now = new Date().toISOString();

		await db.execute({
			sql: `INSERT INTO products
			      (code, name, public_key_hex, encrypted_private_key, key_salt, key_iv, key_tag, created_at, updated_at)
			      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			args: [
				code,
				name,
				publicKey,
				encrypted.encryptedPrivateKey,
				encrypted.keySalt,
				encrypted.keyIv,
				encrypted.keyTag,
				now,
				now
			]
		});

		setSigningUnlockCookie(cookies, locals.session.id, passphrase, url.protocol === 'https:');

		await catatAudit(db, {
			userId: locals.user.id,
			action: 'product_keygen',
			targetType: 'product',
			targetId: code,
			detail: { name, publicKey },
			ipAddress: locals.clientIp
		});

		return {
			createdProduct: {
				code,
				name,
				publicKey,
				pemBackup
			}
		};
	},

	importPem: async ({ request, locals, cookies, url }) => {
		if (!locals.user || !locals.session) return fail(401, { importError: 'Sesi tidak sah.' });

		const db = await getDb();
		const form = await request.formData();
		const code = String(form.get('productCode') ?? '').trim();
		const pemFile = form.get('pemFile');
		const legacyPassphrase = String(form.get('legacyPassphrase') ?? '');
		const inputSigningPassphrase = String(form.get('signingPassphrase') ?? '');
		const unlockStatus = readSigningUnlockStatus(cookies, locals.session.id);
		const signingPassphrase = inputSigningPassphrase || unlockStatus.passphrase || '';

		if (!code) {
			return fail(400, { importError: 'Pilih produk yang akan diimpor kuncinya.' });
		}
		if (!(pemFile instanceof File) || pemFile.size === 0) {
			return fail(400, { importError: 'Pilih berkas .pem kunci privat produk.' });
		}
		if (!legacyPassphrase) {
			return fail(400, { importError: 'Masukkan passphrase berkas .pem lama.' });
		}
		if (signingPassphrase.length < MIN_PASSPHRASE) {
			return fail(400, {
				importError: `Passphrase signing portal minimal ${MIN_PASSPHRASE} karakter.`
			});
		}

		const prodRes = await db.execute({
			sql: `SELECT code, public_key_hex FROM products WHERE code = ?`,
			args: [code]
		});
		const prod = prodRes.rows[0];
		if (!prod) {
			return fail(404, { importError: `Produk "${code}" tidak ditemukan.` });
		}

		const pemText = await pemFile.text();
		let kunciPrivat;
		try {
			kunciPrivat = bukaPemTerenkripsi(pemText, legacyPassphrase, String(prod.public_key_hex));
		} catch (err) {
			return fail(400, {
				importError: err instanceof Error ? err.message : 'Gagal membaca berkas .pem.'
			});
		}

		const encrypted = enkripsiKunciPrivat(kunciPrivat, signingPassphrase);
		await db.execute({
			sql: `UPDATE products
			      SET encrypted_private_key = ?, key_salt = ?, key_iv = ?, key_tag = ?, updated_at = ?
			      WHERE code = ?`,
			args: [
				encrypted.encryptedPrivateKey,
				encrypted.keySalt,
				encrypted.keyIv,
				encrypted.keyTag,
				new Date().toISOString(),
				code
			]
		});

		setSigningUnlockCookie(
			cookies,
			locals.session.id,
			signingPassphrase,
			url.protocol === 'https:'
		);

		await catatAudit(db, {
			userId: locals.user.id,
			action: 'product_key_imported',
			targetType: 'product',
			targetId: code,
			ipAddress: locals.clientIp
		});

		return {
			importedProductCode: code
		};
	}
};
