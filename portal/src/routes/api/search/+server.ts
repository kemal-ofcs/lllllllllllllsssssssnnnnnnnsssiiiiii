import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';

export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.session || locals.session.status !== 'active') {
		return json({ error: 'Tidak diizinkan.' }, { status: 401 });
	}

	const q = (url.searchParams.get('q') ?? '').trim();
	if (q.length < 2) {
		return json({ clients: [], licenses: [], devices: [] });
	}

	const like = `%${q}%`;
	const db = await getDb();

	const [clientsRes, licensesRes, devicesRes] = await Promise.all([
		db.execute({
			sql: `SELECT id, name, category, city, pic_name
			      FROM clients
			      WHERE name LIKE ? OR pic_name LIKE ? OR city LIKE ?
			      ORDER BY updated_at DESC
			      LIMIT 6`,
			args: [like, like, like]
		}),
		db.execute({
			sql: `SELECT uid, license_code, product_code, holder_name, issued_date, is_legacy_duplicate
			      FROM licenses
			      WHERE license_code LIKE ? OR holder_name LIKE ?
			      ORDER BY issued_date DESC, created_at DESC
			      LIMIT 6`,
			args: [like, like]
		}),
		db.execute({
			sql: `SELECT d.device_code, d.device_type, d.human_label, c.id AS client_id, c.name AS client_name
			      FROM client_devices d
			      JOIN clients c ON c.id = d.client_id
			      WHERE d.device_code LIKE ? OR d.human_label LIKE ?
			      ORDER BY d.updated_at DESC
			      LIMIT 6`,
			args: [like, like]
		})
	]);

	return json({
		clients: clientsRes.rows.map((r) => ({
			id: String(r.id),
			name: String(r.name),
			category: String(r.category),
			city: r.city ? String(r.city) : null,
			picName: r.pic_name ? String(r.pic_name) : null
		})),
		licenses: licensesRes.rows.map((r) => ({
			uid: String(r.uid),
			licenseCode: String(r.license_code),
			productCode: String(r.product_code),
			holderName: String(r.holder_name),
			issuedDate: String(r.issued_date),
			isLegacyDuplicate: Number(r.is_legacy_duplicate) === 1
		})),
		devices: devicesRes.rows.map((r) => ({
			deviceCode: String(r.device_code),
			deviceType: String(r.device_type),
			humanLabel: r.human_label ? String(r.human_label) : null,
			clientId: String(r.client_id),
			clientName: String(r.client_name)
		}))
	});
};
