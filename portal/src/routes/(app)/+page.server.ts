import type { PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { pratinjauNomorBerikutnya } from '$lib/server/db/sequence';
import { ambilAntreanTindakLanjut } from '$lib/server/billing/followup';
import { hariIniWib, tambahHari } from '$lib/server/license/format';

export const load: PageServerLoad = async () => {
	const db = await getDb();
	const today = hariIniWib();
	const h14 = tambahHari(today, 14);
	const currentYear = Number(today.slice(0, 4));
	const nextLicenseCode = await pratinjauNomorBerikutnya(db, currentYear);

	const [
		prodStats,
		clientStats,
		subStats,
		licStats,
		expiringStats,
		unpaidStats,
		productsRes,
		recentRes,
		followUpQueue
	] = await Promise.all([
		db.execute(
			`SELECT COUNT(*) AS total,
			        SUM(CASE WHEN encrypted_private_key IS NOT NULL THEN 1 ELSE 0 END) AS with_key
			 FROM products`
		),
		db.execute(`SELECT COUNT(*) AS total FROM clients`),
		db.execute(
			`SELECT COUNT(*) AS total,
			        SUM(CASE WHEN status = 'aktif' THEN 1 ELSE 0 END) AS active
			 FROM client_subscriptions`
		),
		db.execute(`SELECT COUNT(*) AS total FROM licenses`),
		db.execute({
			sql: `SELECT COUNT(*) AS cnt
			      FROM client_subscriptions s
			      JOIN licenses l ON l.uid = s.active_license_uid
			      WHERE s.status IN ('aktif', 'akan_habis', 'trial')
			        AND l.license_type = 'sewa'
			        AND l.expires_at IS NOT NULL
			        AND l.expires_at <= ?`,
			args: [h14]
		}),
		db.execute(
			`SELECT COUNT(*) AS cnt,
			        COALESCE(SUM(amount_idr - paid_idr), 0) AS total_remaining
			 FROM invoices
			 WHERE status IN ('belum_bayar', 'sebagian')`
		),
		db.execute(
			`SELECT p.code, p.name,
			        CASE WHEN p.encrypted_private_key IS NOT NULL THEN 1 ELSE 0 END AS has_key,
			        (SELECT COUNT(*) FROM client_subscriptions s WHERE s.product_code = p.code) AS sub_count,
			        (SELECT COUNT(*) FROM licenses l WHERE l.product_code = p.code) AS lic_count
			 FROM products p
			 ORDER BY p.code ASC`
		),
		db.execute(
			`SELECT l.uid, l.client_id, l.license_code, l.product_code, l.holder_name, l.license_type,
			        l.issued_date, l.expires_at, l.is_legacy_duplicate
			 FROM licenses l
			 ORDER BY l.issued_date DESC, l.created_at DESC, l.license_code DESC
			 LIMIT 10`
		),
		ambilAntreanTindakLanjut(db, today)
	]);

	return {
		nextLicenseCode,
		stats: {
			productsTotal: Number(prodStats.rows[0]?.total ?? 0),
			productsWithKey: Number(prodStats.rows[0]?.with_key ?? 0),
			clientsTotal: Number(clientStats.rows[0]?.total ?? 0),
			subscriptionsTotal: Number(subStats.rows[0]?.total ?? 0),
			subscriptionsActive: Number(subStats.rows[0]?.active ?? 0),
			licensesTotal: Number(licStats.rows[0]?.total ?? 0),
			expiringSoon: Number(expiringStats.rows[0]?.cnt ?? 0),
			unpaidCount: Number(unpaidStats.rows[0]?.cnt ?? 0),
			unpaidTotalIdr: Number(unpaidStats.rows[0]?.total_remaining ?? 0)
		},
		followUpQueue: followUpQueue.slice(0, 12),
		products: productsRes.rows.map((r) => ({
			code: String(r.code),
			name: String(r.name),
			hasKey: Number(r.has_key) === 1,
			subCount: Number(r.sub_count ?? 0),
			licCount: Number(r.lic_count ?? 0)
		})),
		recentLicenses: recentRes.rows.map((r) => ({
			uid: String(r.uid),
			clientId: String(r.client_id),
			licenseCode: String(r.license_code),
			productCode: String(r.product_code),
			holderName: String(r.holder_name),
			licenseType: String(r.license_type),
			issuedDate: String(r.issued_date),
			expiresAt: r.expires_at ? String(r.expires_at) : null,
			isLegacyDuplicate: Number(r.is_legacy_duplicate) === 1
		}))
	};
};
