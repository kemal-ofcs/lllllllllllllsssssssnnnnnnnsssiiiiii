import type { PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { BULK_CSV_TEMPLATE } from '$lib/server/license/bulk';

export const load: PageServerLoad = async ({ locals }) => {
	const db = await getDb();
	const prodsRes = await db.execute(
		`SELECT code, name, CASE WHEN encrypted_private_key IS NOT NULL THEN 1 ELSE 0 END AS has_key
		 FROM products ORDER BY code ASC`
	);

	return {
		signingUnlocked: locals.signingUnlocked,
		csvTemplate: BULK_CSV_TEMPLATE,
		products: prodsRes.rows.map((r) => ({
			code: String(r.code),
			name: String(r.name),
			hasKey: Number(r.has_key) === 1
		}))
	};
};
