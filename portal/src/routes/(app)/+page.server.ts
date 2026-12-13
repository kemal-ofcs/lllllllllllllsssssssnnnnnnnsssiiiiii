import type { PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { pratinjauNomorBerikutnya } from '$lib/server/db/sequence';
import { hariIniWib } from '$lib/server/license/format';

export const load: PageServerLoad = async () => {
	const db = await getDb();
	const currentYear = Number(hariIniWib().slice(0, 4));
	const nextLicenseCode = await pratinjauNomorBerikutnya(db, currentYear);

	const [prodStats, clientStats, subStats, licStats, productsRes, recentRes] = await Promise.all([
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
		)
	]);

	return {
		nextLicenseCode,
		stats: {
			productsTotal: Number(prodStats.rows[0]?.total ?? 0),
			productsWithKey: Number(prodStats.rows[0]?.with_key ?? 0),
			clientsTotal: Number(clientStats.rows[0]?.total ?? 0),
			subscriptionsTotal: Number(subStats.rows[0]?.total ?? 0),
			subscriptionsActive: Number(subStats.rows[0]?.active ?? 0),
			licensesTotal: Number(licStats.rows[0]?.total ?? 0)
		},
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
