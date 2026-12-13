import type { Client } from '@libsql/client';
import {
	hariIniWib,
	normalisasiKodePerangkat,
	POLA_PRODUK,
	tanggalSah
} from '$lib/server/license/format';

export const RUNTIMES_SAH = ['web', 'desktop', 'mobile'] as const;
export type RuntimeHeartbeat = (typeof RUNTIMES_SAH)[number];

export type HeartbeatPayload = {
	v: 1;
	produk: string;
	license_id: string;
	license_hash: string | null;
	runtime: RuntimeHeartbeat;
	device_code: string;
	device_name: string | null;
	website_host: string | null;
	build_date: string | null;
	app_version: string | null;
	license_state: string | null;
	client_date: string | null;
};

export type HasilHeartbeat =
	| {
			ok: true;
			server_date: string;
			directive: string | null;
			latest_license: string | null;
	  }
	| {
			ok: false;
			rateLimited: true;
			message: string;
	  };

const POLA_ID = /^[A-Za-z0-9-]{1,40}$/;
const POLA_SHA256 = /^[0-9a-f]{64}$/;
const MAKS_REQ_PER_JAM = 60;
const RETENSI_HARI = 60;

function bersihkanTeksOpsional(nilai: unknown, maks: number): string | null {
	if (nilai === undefined || nilai === null) return null;
	if (typeof nilai !== 'string') return null;
	const bersih = nilai.trim();
	if (!bersih) return null;
	return bersih.slice(0, maks);
}

export function validasiPayloadHeartbeat(raw: unknown): HeartbeatPayload {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
		throw new Error('Payload heartbeat harus berupa objek JSON.');
	}
	const obj = raw as Record<string, unknown>;
	if (obj.v !== 1) {
		throw new Error('Versi heartbeat tidak didukung.');
	}
	if (typeof obj.produk !== 'string' || !POLA_PRODUK.test(obj.produk)) {
		throw new Error('Kode produk tidak sah.');
	}
	if (typeof obj.license_id !== 'string' || !POLA_ID.test(obj.license_id)) {
		throw new Error('ID lisensi tidak sah.');
	}
	const licenseHashRaw = bersihkanTeksOpsional(obj.license_hash, 64)?.toLowerCase() ?? null;
	const license_hash = licenseHashRaw && POLA_SHA256.test(licenseHashRaw) ? licenseHashRaw : null;

	if (
		typeof obj.runtime !== 'string' ||
		!(RUNTIMES_SAH as readonly string[]).includes(obj.runtime)
	) {
		throw new Error('Runtime tidak sah.');
	}

	const deviceRaw = bersihkanTeksOpsional(obj.device_code, 40);
	if (!deviceRaw) {
		throw new Error('Kode perangkat/instance wajib diisi.');
	}

	const buildRaw = bersihkanTeksOpsional(obj.build_date, 10);
	const clientDateRaw = bersihkanTeksOpsional(obj.client_date, 10);
	const websiteRaw = bersihkanTeksOpsional(obj.website_host, 253)?.toLowerCase() ?? null;

	return {
		v: 1,
		produk: obj.produk,
		license_id: obj.license_id,
		license_hash,
		runtime: obj.runtime as RuntimeHeartbeat,
		device_code: normalisasiKodePerangkat(deviceRaw),
		device_name: bersihkanTeksOpsional(obj.device_name, 120),
		website_host: websiteRaw,
		build_date: buildRaw && tanggalSah(buildRaw) ? buildRaw : null,
		app_version: bersihkanTeksOpsional(obj.app_version, 40),
		license_state: bersihkanTeksOpsional(obj.license_state, 32),
		client_date: clientDateRaw && tanggalSah(clientDateRaw) ? clientDateRaw : null
	};
}

function selisihHariAbsolut(tglA: string, tglB: string): number {
	const a = Date.parse(`${tglA}T00:00:00Z`);
	const b = Date.parse(`${tglB}T00:00:00Z`);
	return Math.abs(Math.round((a - b) / 86_400_000));
}

function lisensiCocokUntukRuntime(
	lic: {
		product_code: string;
		devices_json: string;
		kunci_mobile: number;
		instance_web: string | null;
	},
	payload: HeartbeatPayload
): boolean {
	if (lic.product_code !== payload.produk) return false;
	const devices = JSON.parse(lic.devices_json) as string[];
	if (payload.runtime === 'web') {
		if (lic.instance_web && lic.instance_web !== payload.device_code) {
			return false;
		}
		return true;
	}
	if (payload.runtime === 'mobile' && lic.kunci_mobile === 0) {
		return true;
	}
	if (devices.length === 0) return true;
	return devices.includes(payload.device_code);
}

/**
 * Proses heartbeat publik dari klien (Zero Hot-Key: tidak pernah mendekripsi
 * kunci privat atau menandatangani apa pun secara langsung).
 */
export async function prosesHeartbeat(
	db: Client,
	rawPayload: unknown,
	clientIp: string | null
): Promise<HasilHeartbeat> {
	const payload = validasiPayloadHeartbeat(rawPayload);
	const serverDate = hariIniWib();
	const now = Date.now();
	const nowIso = new Date(now).toISOString();
	const oneHourAgoIso = new Date(now - 3_600_000).toISOString();

	const rlRes = await db.execute({
		sql: `SELECT COUNT(*) AS cnt
		      FROM heartbeats
		      WHERE product_code = ? AND license_code = ? AND COALESCE(client_ip, '') = ? AND received_at >= ?`,
		args: [payload.produk, payload.license_id, clientIp ?? '', oneHourAgoIso]
	});
	if (Number(rlRes.rows[0]?.cnt ?? 0) >= MAKS_REQ_PER_JAM) {
		return {
			ok: false,
			rateLimited: true,
			message: 'Terlalu banyak permintaan heartbeat. Coba lagi nanti.'
		};
	}

	await db.execute({
		sql: `INSERT INTO heartbeats
		      (license_code, product_code, license_hash, runtime, device_code, device_name, website_host,
		       build_date, app_version, license_state, client_ip, server_date, received_at)
		      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		args: [
			payload.license_id,
			payload.produk,
			payload.license_hash,
			payload.runtime,
			payload.device_code,
			payload.device_name,
			payload.website_host,
			payload.build_date,
			payload.app_version,
			payload.license_state,
			clientIp,
			serverDate,
			nowIso
		]
	});

	// Retensi 60 hari
	const cutoff60d = new Date(now - RETENSI_HARI * 86_400_000).toISOString();
	await db.execute({
		sql: `DELETE FROM heartbeats WHERE received_at < ?`,
		args: [cutoff60d]
	});

	// Cari lisensi yang dilaporkan klien
	let licRow = payload.license_hash
		? (
				await db.execute({
					sql: `SELECT uid, license_code, product_code, client_id, subscription_id, license_type,
					             devices_json, kunci_mobile, instance_web, websites_json
					      FROM licenses
					      WHERE license_hash = ?
					      LIMIT 1`,
					args: [payload.license_hash]
				})
			).rows[0]
		: undefined;

	if (!licRow) {
		licRow = (
			await db.execute({
				sql: `SELECT uid, license_code, product_code, client_id, subscription_id, license_type,
				             devices_json, kunci_mobile, instance_web, websites_json
				      FROM licenses
				      WHERE product_code = ? AND license_code = ? AND is_legacy_duplicate = 0
				      LIMIT 1`,
				args: [payload.produk, payload.license_id]
			})
		).rows[0];
	}

	if (!licRow) {
		return {
			ok: true,
			server_date: serverDate,
			directive: null,
			latest_license: null
		};
	}

	const clientId = String(licRow.client_id);
	const subId = licRow.subscription_id ? String(licRow.subscription_id) : null;

	const subRes = await db.execute({
		sql: subId
			? `SELECT id, active_license_uid, directive_action, signed_directive, anomaly_flag, anomaly_reason
			   FROM client_subscriptions WHERE id = ? LIMIT 1`
			: `SELECT id, active_license_uid, directive_action, signed_directive, anomaly_flag, anomaly_reason
			   FROM client_subscriptions WHERE client_id = ? AND product_code = ? LIMIT 1`,
		args: subId ? [subId] : [clientId, payload.produk]
	});
	const sub = subRes.rows[0];

	// Perbarui detected_name & last_seen_at di client_devices bila perangkat dikenal
	await db.execute({
		sql: `UPDATE client_devices
		      SET last_seen_at = ?,
		          detected_name = COALESCE(?, detected_name),
		          updated_at = ?
		      WHERE client_id = ? AND device_code = ?`,
		args: [nowIso, payload.device_name, nowIso, clientId, payload.device_code]
	});

	if (!sub) {
		return {
			ok: true,
			server_date: serverDate,
			directive: null,
			latest_license: null
		};
	}

	const resolvedSubId = String(sub.id);
	const activeLicenseUid = sub.active_license_uid ? String(sub.active_license_uid) : null;
	const directiveAction = String(sub.directive_action ?? 'ok');
	const signedDirective = sub.signed_directive ? String(sub.signed_directive) : null;

	// Deteksi anomali dalam 24 jam terakhir
	const oneDayAgoIso = new Date(now - 86_400_000).toISOString();
	const alasanAnomali: string[] = [];

	const allowedWebsites = JSON.parse(String(licRow.websites_json ?? '[]')) as string[];
	const allowedDevices = JSON.parse(String(licRow.devices_json ?? '[]')) as string[];
	const licenseType = String(licRow.license_type);

	if (payload.runtime === 'web') {
		const hostsRes = await db.execute({
			sql: `SELECT DISTINCT website_host
			      FROM heartbeats
			      WHERE product_code = ? AND license_code = ? AND runtime = 'web'
			        AND website_host IS NOT NULL AND received_at >= ?`,
			args: [payload.produk, payload.license_id, oneDayAgoIso]
		});
		const hosts = hostsRes.rows.map((r) => String(r.website_host));
		const unknownHosts =
			allowedWebsites.length > 0
				? hosts.filter((h) => !allowedWebsites.includes(h))
				: hosts;
		if (hosts.length >= 2 && unknownHosts.length > 0) {
			alasanAnomali.push(
				`Domain Web ganda/tak terdaftar dalam 24 jam: ${unknownHosts.join(', ')}`
			);
		}
	}

	if (allowedDevices.length > 0 && !payload.device_code.startsWith('S-')) {
		const devRes = await db.execute({
			sql: `SELECT DISTINCT device_code
			      FROM heartbeats
			      WHERE product_code = ? AND license_code = ? AND device_code NOT LIKE 'S-%'
			        AND received_at >= ?`,
			args: [payload.produk, payload.license_id, oneDayAgoIso]
		});
		const seenDevices = devRes.rows.map((r) => String(r.device_code));
		if (seenDevices.length > allowedDevices.length) {
			alasanAnomali.push(
				`Jumlah perangkat aktif (${seenDevices.length}) melebihi daftar lisensi (${allowedDevices.length}) dalam 24 jam.`
			);
		}
	}

	if (licenseType === 'sewa' && payload.client_date) {
		const drift = selisihHariAbsolut(payload.client_date, serverDate);
		if (drift > 2) {
			alasanAnomali.push(
				`Jam sistem klien (${payload.client_date}) berbeda ${drift} hari dari server (${serverDate}).`
			);
		}
	}

	const hasNewAnomaly = alasanAnomali.length > 0;
	const nextAnomalyFlag = hasNewAnomaly ? 1 : Number(sub.anomaly_flag ?? 0);
	const nextAnomalyReason = hasNewAnomaly
		? alasanAnomali.join(' | ')
		: sub.anomaly_reason
			? String(sub.anomaly_reason)
			: null;

	await db.execute({
		sql: `UPDATE client_subscriptions
		      SET last_heartbeat_at = ?,
		          last_app_version = COALESCE(?, last_app_version),
		          last_build_date = COALESCE(?, last_build_date),
		          last_runtime = ?,
		          last_host = COALESCE(?, last_host),
		          anomaly_flag = ?,
		          anomaly_reason = ?,
		          updated_at = ?
		      WHERE id = ?`,
		args: [
			nowIso,
			payload.app_version,
			payload.build_date,
			payload.runtime,
			payload.website_host,
			nextAnomalyFlag,
			nextAnomalyReason,
			nowIso,
			resolvedSubId
		]
	});

	// Auto-pull lisensi terbaru jika ada perpanjangan & tidak dicabut
	let latestLicense: string | null = null;
	if (
		activeLicenseUid &&
		activeLicenseUid !== String(licRow.uid) &&
		directiveAction !== 'revoked'
	) {
		const activeRes = await db.execute({
			sql: `SELECT product_code, devices_json, kunci_mobile, instance_web, license_text
			      FROM licenses
			      WHERE uid = ?
			      LIMIT 1`,
			args: [activeLicenseUid]
		});
		const activeLic = activeRes.rows[0];
		if (
			activeLic &&
			lisensiCocokUntukRuntime(
				{
					product_code: String(activeLic.product_code),
					devices_json: String(activeLic.devices_json),
					kunci_mobile: Number(activeLic.kunci_mobile ?? 0),
					instance_web: activeLic.instance_web ? String(activeLic.instance_web) : null
				},
				payload
			)
		) {
			latestLicense = String(activeLic.license_text);
		}
	}

	return {
		ok: true,
		server_date: serverDate,
		directive: signedDirective,
		latest_license: latestLicense
	};
}
