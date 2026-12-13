import type { PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';

export const load: PageServerLoad = async ({ url }) => {
	const db = await getDb();
	const q = (url.searchParams.get('q') ?? '').trim();
	const product = (url.searchParams.get('product') ?? '').trim();
	const jenis = (url.searchParams.get('jenis') ?? '').trim();

	const conditions: string[] = [];
	const args: (string | number)[] = [];

	if (q) {
		const like = `%${q}%`;
		conditions.push(`(l.license_code LIKE ? OR l.holder_name LIKE ? OR COALESCE(l.instance_web, '') LIKE ?)`);
		args.push(like, like, like);
	}
	if (product) {
		conditions.push(`l.product_code = ?`);
		args.push(product);
	}
	if (jenis) {
		conditions.push(`l.license_type = ?`);
		args.push(jenis);
	}

	const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

	const [licsRes, prodsRes] = await Promise.all([
		db.execute({
			sql: `SELECT l.uid, l.license_code, l.product_code, l.client_id, l.holder_name,
			             l.license_type, l.issued_date, l.updates_until, l.expires_at,
			             l.license_text, l.is_legacy_duplicate
			      FROM licenses l
			      ${whereClause}
			      ORDER BY l.issued_date DESC, l.created_at DESC, l.license_code DESC
			      LIMIT 100`,
			args
		}),
		db.execute(`SELECT code FROM products ORDER BY code ASC`)
	]);

	return {
		filters: { q, product, jenis },
		products: prodsRes.rows.map((r) => String(r.code)),
		licenses: licsRes.rows.map((r) => ({
			uid: String(r.uid),
			licenseCode: String(r.license_code),
			productCode: String(r.product_code),
			clientId: String(r.client_id),
			holderName: String(r.holder_name),
			licenseType: String(r.license_type),
			issuedDate: String(r.issued_date),
			updatesUntil: String(r.updates_until),
			expiresAt: r.expires_at ? String(r.expires_at) : null,
			licenseText: String(r.license_text),
			isLegacyDuplicate: Number(r.is_legacy_duplicate) === 1
		}))
	};
};
