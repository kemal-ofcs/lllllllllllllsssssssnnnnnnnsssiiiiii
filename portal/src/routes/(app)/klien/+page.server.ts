import crypto from 'node:crypto';
import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';
import { catatAudit } from '$lib/server/auth/audit';
import { buatLinkWa, KATEGORI_KLIEN, normalisasiWa } from '$lib/utils/detect';

export const load: PageServerLoad = async ({ url }) => {
	const db = await getDb();
	const q = (url.searchParams.get('q') ?? '').trim();
	const category = (url.searchParams.get('category') ?? '').trim();
	const status = (url.searchParams.get('status') ?? '').trim();

	const conditions: string[] = [];
	const args: (string | number)[] = [];

	if (q) {
		const like = `%${q}%`;
		conditions.push(
			`(c.name LIKE ? OR COALESCE(c.pic_name, '') LIKE ? OR COALESCE(c.city, '') LIKE ?
			  OR EXISTS (SELECT 1 FROM client_devices d WHERE d.client_id = c.id AND d.device_code LIKE ?)
			  OR EXISTS (SELECT 1 FROM licenses l WHERE l.client_id = c.id AND l.license_code LIKE ?))`
		);
		args.push(like, like, like, like, like);
	}
	if (category) {
		conditions.push(`c.category = ?`);
		args.push(category);
	}
	if (status) {
		conditions.push(
			`EXISTS (SELECT 1 FROM client_subscriptions s WHERE s.client_id = c.id AND s.status = ?)`
		);
		args.push(status);
	}

	const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

	const res = await db.execute({
		sql: `SELECT c.id, c.name, c.category, c.city, c.province, c.pic_name, c.pic_wa, c.email, c.updated_at,
		             (SELECT COUNT(*) FROM client_subscriptions s WHERE s.client_id = c.id) AS sub_count,
		             (SELECT COUNT(*) FROM client_devices d WHERE d.client_id = c.id AND d.status = 'aktif') AS dev_count,
		             (SELECT COUNT(*) FROM licenses l WHERE l.client_id = c.id) AS lic_count,
		             (SELECT GROUP_CONCAT(s.product_code || ':' || s.status, '|')
		              FROM client_subscriptions s WHERE s.client_id = c.id) AS sub_summary
		      FROM clients c
		      ${whereClause}
		      ORDER BY c.updated_at DESC, c.name ASC`,
		args
	});

	return {
		filters: { q, category, status },
		clients: res.rows.map((r) => {
			const name = String(r.name);
			const picName = r.pic_name ? String(r.pic_name) : null;
			const picWa = r.pic_wa ? String(r.pic_wa) : null;
			const summaryRaw = r.sub_summary ? String(r.sub_summary) : '';
			const subscriptions = summaryRaw
				? summaryRaw.split('|').map((pair) => {
						const [productCode, subStatus] = pair.split(':');
						return { productCode: productCode ?? '', status: subStatus ?? 'aktif' };
					})
				: [];

			return {
				id: String(r.id),
				name,
				category: String(r.category),
				city: r.city ? String(r.city) : null,
				province: r.province ? String(r.province) : null,
				picName,
				picWa,
				email: r.email ? String(r.email) : null,
				subCount: Number(r.sub_count ?? 0),
				devCount: Number(r.dev_count ?? 0),
				licCount: Number(r.lic_count ?? 0),
				subscriptions,
				waLink: buatLinkWa(picWa, `Halo Bapak/Ibu ${picName || name},`)
			};
		})
	};
};

export const actions: Actions = {
	createClient: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { error: 'Tidak diizinkan.' });

		const db = await getDb();
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const category = String(form.get('category') ?? 'Lainnya').trim();
		const city = String(form.get('city') ?? '').trim() || null;
		const province = String(form.get('province') ?? '').trim() || null;
		const address = String(form.get('address') ?? '').trim() || null;
		const picName = String(form.get('picName') ?? '').trim() || null;
		const picWaRaw = String(form.get('picWa') ?? '').trim();
		const picWa = picWaRaw ? normalisasiWa(picWaRaw) || null : null;
		const email = String(form.get('email') ?? '').trim() || null;
		const notes = String(form.get('notes') ?? '').trim() || null;

		if (!name || name.length > 120) {
			return fail(400, { error: 'Nama instansi wajib diisi (maks 120 karakter).' });
		}
		if (!(KATEGORI_KLIEN as readonly string[]).includes(category)) {
			return fail(400, { error: 'Kategori instansi tidak sah.' });
		}

		const normalizedName = name.toLowerCase();
		const dup = await db.execute({
			sql: `SELECT id FROM clients WHERE normalized_name = ?`,
			args: [normalizedName]
		});
		if (dup.rows[0]) {
			return fail(400, { error: `Instansi "${name}" sudah terdaftar.` });
		}

		const id = crypto.randomUUID();
		const now = new Date().toISOString();
		await db.execute({
			sql: `INSERT INTO clients
			      (id, name, normalized_name, category, city, province, address, pic_name, pic_wa, email, notes, created_at, updated_at)
			      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			args: [id, name, normalizedName, category, city, province, address, picName, picWa, email, notes, now, now]
		});

		await catatAudit(db, {
			userId: locals.user.id,
			action: 'client_created',
			targetType: 'client',
			targetId: id,
			detail: { name, category },
			ipAddress: locals.clientIp
		});

		throw redirect(303, `/klien/${id}`);
	}
};
