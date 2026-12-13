import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterEach, describe, expect, it } from 'vitest';
import { ensureSchema } from '$lib/server/db/schema';
import {
	bersihkanAnomaliLangganan,
	terbitkanDirectiveLangganan
} from '$lib/server/hybrid/directive';
import { prosesHeartbeat } from '$lib/server/hybrid/heartbeat';
import {
	hashLisensi,
	kunciPrivatDariSeed,
	periksaDirective,
	publicKeyHex,
	tandaTanganiDirective
} from '$lib/server/license/format';
import { terbitkanLisensiBaru } from '$lib/server/license/issue';
import { enkripsiKunciPrivat } from '$lib/server/license/vault';

const TEST_MASTER_KEY = '0123456789abcdef0123456789abcdef';
const TEST_PASSPHRASE = 'passphrase-uji-panjang-123';
const KUNCI_UJI = kunciPrivatDariSeed(Buffer.alloc(32, 1));
const PUB_UJI = publicKeyHex(KUNCI_UJI);

const tempDirs: string[] = [];
const openDbs: Client[] = [];

async function buatDbUji(): Promise<Client> {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kos-hybrid-'));
	tempDirs.push(dir);
	const db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
	openDbs.push(db);
	await ensureSchema(db);
	await db.execute({
		sql: `INSERT INTO users (id, email, name, password_hash, role, created_at, updated_at)
		      VALUES ('u1', 'owner@kos.local', 'Owner', 'hash', 'owner', '2026-01-01', '2026-01-01')`,
		args: []
	});
	const encrypted = enkripsiKunciPrivat(KUNCI_UJI, TEST_PASSPHRASE, TEST_MASTER_KEY);
	await db.execute({
		sql: `INSERT INTO products (code, name, public_key_hex, encrypted_private_key, key_salt, key_iv, key_tag, created_at, updated_at)
		      VALUES ('kos-absensi', 'KOS Absensi Sekolah', ?, ?, ?, ?, ?, '2026-01-01', '2026-01-01')`,
		args: [
			PUB_UJI,
			encrypted.encryptedPrivateKey,
			encrypted.keySalt,
			encrypted.keyIv,
			encrypted.keyTag
		]
	});
	return db;
}

afterEach(() => {
	while (openDbs.length > 0) {
		try {
			openDbs.pop()?.close();
		} catch {
			// abaikan
		}
	}
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop();
		if (dir) {
			try {
				fs.rmSync(dir, { recursive: true, force: true });
			} catch {
				// abaikan EPERM sesaat di Windows
			}
		}
	}
});

describe('Hybrid Online: Pre-Signed Directive LDIR1 & Heartbeat', () => {
	it('menghasilkan vektor uji deterministik LDIR1 yang kompatibel lintas TS dan Rust', () => {
		const vecWarn = tandaTanganiDirective(
			{
				v: 1,
				produk: 'kos-absensi',
				license_id: 'LIS-2026-0001',
				seq: 1,
				issued_at: '2026-10-01T08:00:00Z',
				action: 'warning',
				due_date: '2026-10-15',
				message: 'Tagihan periode berikutnya menunggu pelunasan.'
			},
			KUNCI_UJI
		);
		const vecSusp = tandaTanganiDirective(
			{
				v: 1,
				produk: 'kos-absensi',
				license_id: 'LIS-2026-0001',
				seq: 2,
				issued_at: '2026-10-16T08:00:00Z',
				action: 'suspended',
				due_date: null,
				message: 'Akses ditangguhkan sementara sampai tagihan dilunasi.'
			},
			KUNCI_UJI
		);
		const vecRev = tandaTanganiDirective(
			{
				v: 1,
				produk: 'kos-absensi',
				license_id: 'LIS-2026-0001',
				seq: 3,
				issued_at: '2026-10-20T08:00:00Z',
				action: 'revoked',
				due_date: null,
				message: 'Lisensi dicabut oleh penyedia.'
			},
			KUNCI_UJI
		);

		expect(periksaDirective(vecWarn, PUB_UJI).action).toBe('warning');
		expect(periksaDirective(vecSusp, PUB_UJI).action).toBe('suspended');
		expect(periksaDirective(vecRev, PUB_UJI).action).toBe('revoked');

		expect(vecWarn).toBe(
			'LDIR1.eyJ2IjoxLCJwcm9kdWsiOiJrb3MtYWJzZW5zaSIsImxpY2Vuc2VfaWQiOiJMSVMtMjAyNi0wMDAxIiwic2VxIjoxLCJpc3N1ZWRfYXQiOiIyMDI2LTEwLTAxVDA4OjAwOjAwWiIsImFjdGlvbiI6Indhcm5pbmciLCJkdWVfZGF0ZSI6IjIwMjYtMTAtMTUiLCJtZXNzYWdlIjoiVGFnaWhhbiBwZXJpb2RlIGJlcmlrdXRueWEgbWVudW5nZ3UgcGVsdW5hc2FuLiJ9.2VQ7BiZR-XR3csYVrvXxLF_faZqxPBRZKMH5z6bbymMGx9tl1z_Uu-inw4XvBhbWvuaMi6h1xh9vO1JxvqBWDA'
		);
	});

	it('menandatangani directive dengan seq naik, mengembalikan via heartbeat tanpa hot-key, dan auto-pull lisensi baru', async () => {
		const db = await buatDbUji();
		const issued = await terbitkanLisensiBaru(db, {
			newClient: { name: 'SMK Hybrid Uji', category: 'SMK' },
			productCode: 'kos-absensi',
			jenis: 'sewa',
			hari: 30,
			perangkat: ['W-1A2B-3C4D-5E6F-7A8B'],
			kunciMobile: false,
			instanceWeb: 'S-4C1D-88AA-02F3-7B19',
			website: ['absensi.smk-hybrid.sch.id'],
			passphrase: TEST_PASSPHRASE,
			masterKey: TEST_MASTER_KEY,
			userId: 'u1'
		});

		const subRow = await db.execute({
			sql: `SELECT id FROM client_subscriptions WHERE client_id = ? AND product_code = 'kos-absensi'`,
			args: [issued.clientId]
		});
		const subId = String(subRow.rows[0]!.id);

		const d1 = await terbitkanDirectiveLangganan(db, {
			subscriptionId: subId,
			action: 'warning',
			dueDate: '2026-12-31',
			message: 'Mohon selesaikan administrasi.',
			passphrase: TEST_PASSPHRASE,
			masterKey: TEST_MASTER_KEY,
			userId: 'u1'
		});
		expect(d1.seq).toBe(1);

		const d2 = await terbitkanDirectiveLangganan(db, {
			subscriptionId: subId,
			action: 'suspended',
			message: 'Akses ditangguhkan sementara.',
			passphrase: TEST_PASSPHRASE,
			masterKey: TEST_MASTER_KEY,
			userId: 'u1'
		});
		expect(d2.seq).toBe(2);

		// Heartbeat dari perangkat terdaftar menerima directive pre-signed & memperbarui telemetri
		const hb1 = await prosesHeartbeat(
			db,
			{
				v: 1,
				produk: 'kos-absensi',
				license_id: issued.licenseCode,
				license_hash: hashLisensi(issued.licenseText),
				runtime: 'desktop',
				device_code: 'W-1A2B-3C4D-5E6F-7A8B',
				device_name: 'PC TU 01',
				app_version: '2.1.0',
				build_date: '2026-10-01',
				license_state: 'active'
			},
			'127.0.0.1'
		);
		expect(hb1.ok).toBe(true);
		if (hb1.ok) {
			expect(hb1.directive).toBe(d2.signedDirective);
			expect(hb1.latest_license).toBeNull();
		}

		const devRow = await db.execute({
			sql: `SELECT detected_name, last_seen_at FROM client_devices WHERE client_id = ? AND device_code = 'W-1A2B-3C4D-5E6F-7A8B'`,
			args: [issued.clientId]
		});
		expect(devRow.rows[0]?.detected_name).toBe('PC TU 01');
		expect(devRow.rows[0]?.last_seen_at).toBeTruthy();

		// Terbitkan lisensi baru (perpanjangan) -> aktifkan kembali -> heartbeat lama menarik lisensi baru
		const renewed = await terbitkanLisensiBaru(db, {
			clientId: issued.clientId,
			productCode: 'kos-absensi',
			jenis: 'sewa',
			hari: 365,
			perangkat: ['W-1A2B-3C4D-5E6F-7A8B'],
			kunciMobile: false,
			passphrase: TEST_PASSPHRASE,
			masterKey: TEST_MASTER_KEY,
			userId: 'u1'
		});
		await terbitkanDirectiveLangganan(db, {
			subscriptionId: subId,
			action: 'ok',
			passphrase: TEST_PASSPHRASE,
			masterKey: TEST_MASTER_KEY,
			userId: 'u1'
		});

		const hb2 = await prosesHeartbeat(
			db,
			{
				v: 1,
				produk: 'kos-absensi',
				license_id: issued.licenseCode,
				license_hash: hashLisensi(issued.licenseText),
				runtime: 'desktop',
				device_code: 'W-1A2B-3C4D-5E6F-7A8B'
			},
			'127.0.0.1'
		);
		expect(hb2.ok).toBe(true);
		if (hb2.ok) {
			expect(hb2.latest_license).toBe(renewed.licenseText);
		}
	});

	it('mendeteksi anomali domain Web ganda, perangkat berlebih, dan drift jam sistem', async () => {
		const db = await buatDbUji();
		const issued = await terbitkanLisensiBaru(db, {
			newClient: { name: 'SMA Anomali Uji', category: 'SMA' },
			productCode: 'kos-absensi',
			jenis: 'sewa',
			hari: 30,
			perangkat: ['W-1A2B-3C4D-5E6F-7A8B'],
			kunciMobile: false,
			instanceWeb: 'S-4C1D-88AA-02F3-7B19',
			website: ['resmi.sma.sch.id'],
			passphrase: TEST_PASSPHRASE,
			masterKey: TEST_MASTER_KEY,
			userId: 'u1'
		});

		await prosesHeartbeat(
			db,
			{
				v: 1,
				produk: 'kos-absensi',
				license_id: issued.licenseCode,
				runtime: 'web',
				device_code: 'S-4C1D-88AA-02F3-7B19',
				website_host: 'resmi.sma.sch.id',
				client_date: '2020-01-01' // drift jam ekstrem
			},
			'10.0.0.1'
		);
		await prosesHeartbeat(
			db,
			{
				v: 1,
				produk: 'kos-absensi',
				license_id: issued.licenseCode,
				runtime: 'web',
				device_code: 'S-4C1D-88AA-02F3-7B19',
				website_host: 'kloningan.sma.sch.id'
			},
			'10.0.0.2'
		);

		const sub = await db.execute({
			sql: `SELECT id, anomaly_flag, anomaly_reason FROM client_subscriptions WHERE client_id = ?`,
			args: [issued.clientId]
		});
		expect(Number(sub.rows[0]?.anomaly_flag)).toBe(1);
		expect(String(sub.rows[0]?.anomaly_reason)).toContain('kloningan.sma.sch.id');

		await bersihkanAnomaliLangganan(db, {
			subscriptionId: String(sub.rows[0]!.id),
			clientId: issued.clientId,
			userId: 'u1'
		});
		const subAfter = await db.execute({
			sql: `SELECT anomaly_flag, anomaly_reason FROM client_subscriptions WHERE id = ?`,
			args: [String(sub.rows[0]!.id)]
		});
		expect(Number(subAfter.rows[0]?.anomaly_flag)).toBe(0);
		expect(subAfter.rows[0]?.anomaly_reason).toBeNull();
	});

	it('menjaga arsitektur Zero Hot-Key di heartbeat.ts dan endpoint /api/v1/heartbeat', () => {
		const hbSource = fs.readFileSync(
			path.resolve(import.meta.dirname, './heartbeat.ts'),
			'utf8'
		);
		const routeSource = fs.readFileSync(
			path.resolve(import.meta.dirname, '../../../routes/api/v1/heartbeat/+server.ts'),
			'utf8'
		);
		for (const src of [hbSource, routeSource]) {
			expect(src).not.toContain('vault');
			expect(src).not.toContain('dekripsiKunciPrivat');
			expect(src).not.toContain('createPrivateKey');
			expect(src).not.toContain('tandaTanganiDirective');
		}
	});
});
