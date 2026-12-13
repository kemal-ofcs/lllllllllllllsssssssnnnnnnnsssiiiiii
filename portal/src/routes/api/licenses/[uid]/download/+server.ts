import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';
import { slugPemegang } from '$lib/utils/detect';

export const GET: RequestHandler = async ({ params, locals }) => {
	if (!locals.session || locals.session.status !== 'active') {
		throw error(401, 'Tidak diizinkan.');
	}

	const db = await getDb();
	const res = await db.execute({
		sql: `SELECT license_code, holder_name, license_text FROM licenses WHERE uid = ?`,
		args: [params.uid]
	});
	const row = res.rows[0];
	if (!row) {
		throw error(404, 'Lisensi tidak ditemukan.');
	}

	const licenseCode = String(row.license_code);
	const holderName = String(row.holder_name);
	const fileName = `${licenseCode}_${slugPemegang(holderName)}.lic`;

	return new Response(`${String(row.license_text)}\n`, {
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			'Content-Disposition': `attachment; filename="${fileName}"`
		}
	});
};
