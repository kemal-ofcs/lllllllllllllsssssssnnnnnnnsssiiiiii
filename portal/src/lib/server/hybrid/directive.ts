import type { Client } from '@libsql/client';
import { catatAudit } from '$lib/server/auth/audit';
import {
	AKSI_DIRECTIVE,
	type AksiDirective,
	periksaDirective,
	tandaTanganiDirective,
	tanggalSah
} from '$lib/server/license/format';
import { dekripsiKunciPrivat } from '$lib/server/license/vault';

export type TerbitkanDirectiveInput = {
	subscriptionId: string;
	action: AksiDirective;
	dueDate?: string | null;
	message?: string | null;
	passphrase: string;
	userId: string;
	ipAddress?: string | null;
	masterKey?: string;
};

export type HasilDirective = {
	signedDirective: string;
	seq: number;
	action: AksiDirective;
	licenseCode: string;
};

export async function terbitkanDirectiveLangganan(
	db: Client,
	input: TerbitkanDirectiveInput
): Promise<HasilDirective> {
	if (!(AKSI_DIRECTIVE as readonly string[]).includes(input.action)) {
		throw new Error('Aksi directive tidak dikenal.');
	}

	const dueDate = input.dueDate?.trim() || null;
	if (dueDate && !tanggalSah(dueDate)) {
		throw new Error('Format batas waktu harus YYYY-MM-DD.');
	}

	const message = input.message?.trim() || null;
	if (message && [...message].length > 300) {
		throw new Error('Pesan directive maksimal 300 karakter.');
	}

	const res = await db.execute({
		sql: `SELECT s.id, s.client_id, s.product_code, s.status, s.active_license_uid, s.directive_seq,
		             p.encrypted_private_key, p.key_salt, p.key_iv, p.key_tag, p.public_key_hex,
		             l.license_code
		      FROM client_subscriptions s
		      JOIN products p ON p.code = s.product_code
		      LEFT JOIN licenses l ON l.uid = s.active_license_uid
		      WHERE s.id = ?
		      LIMIT 1`,
		args: [input.subscriptionId]
	});
	const row = res.rows[0];
	if (!row) {
		throw new Error('Langganan tidak ditemukan.');
	}
	if (!row.active_license_uid || !row.license_code) {
		throw new Error('Langganan belum memiliki lisensi aktif untuk ditandatangani.');
	}
	if (!row.encrypted_private_key || !row.key_salt || !row.key_iv || !row.key_tag) {
		throw new Error(`Produk ${String(row.product_code)} belum memiliki kunci privat.`);
	}

	// Dekripsi kunci privat sebelum mengubah DB
	const privateKey = dekripsiKunciPrivat(
		{
			encryptedPrivateKey: String(row.encrypted_private_key),
			keySalt: String(row.key_salt),
			keyIv: String(row.key_iv),
			keyTag: String(row.key_tag)
		},
		input.passphrase,
		String(row.public_key_hex),
		input.masterKey
	);

	const nextSeq = Number(row.directive_seq ?? 0) + 1;
	const issuedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
	const productCode = String(row.product_code);
	const licenseCode = String(row.license_code);

	const signedDirective = tandaTanganiDirective(
		{
			v: 1,
			produk: productCode,
			license_id: licenseCode,
			seq: nextSeq,
			issued_at: issuedAt,
			action: input.action,
			due_date: dueDate,
			message
		},
		privateKey
	);

	periksaDirective(signedDirective, String(row.public_key_hex));

	let nextStatus = String(row.status);
	if (input.action === 'suspended') {
		nextStatus = 'suspended';
	} else if (input.action === 'revoked') {
		nextStatus = 'nonaktif';
	} else if (input.action === 'ok') {
		nextStatus = 'aktif';
	}

	await db.execute({
		sql: `UPDATE client_subscriptions
		      SET directive_action = ?,
		          directive_seq = ?,
		          signed_directive = ?,
		          status = ?,
		          updated_at = ?
		      WHERE id = ?`,
		args: [
			input.action,
			nextSeq,
			signedDirective,
			nextStatus,
			new Date().toISOString(),
			input.subscriptionId
		]
	});

	await catatAudit(db, {
		userId: input.userId,
		action: 'directive_signed',
		targetType: 'subscription',
		targetId: input.subscriptionId,
		detail: {
			action: input.action,
			seq: nextSeq,
			licenseCode,
			dueDate
		},
		ipAddress: input.ipAddress
	});

	return {
		signedDirective,
		seq: nextSeq,
		action: input.action,
		licenseCode
	};
}

export async function bersihkanAnomaliLangganan(
	db: Client,
	input: {
		subscriptionId: string;
		clientId: string;
		userId: string;
		ipAddress?: string | null;
	}
): Promise<void> {
	await db.execute({
		sql: `UPDATE client_subscriptions
		      SET anomaly_flag = 0, anomaly_reason = NULL, updated_at = ?
		      WHERE id = ? AND client_id = ?`,
		args: [new Date().toISOString(), input.subscriptionId, input.clientId]
	});

	await catatAudit(db, {
		userId: input.userId,
		action: 'anomaly_dismissed',
		targetType: 'subscription',
		targetId: input.subscriptionId,
		ipAddress: input.ipAddress
	});
}
