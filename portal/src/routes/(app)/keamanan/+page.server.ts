import type { PageServerLoad } from './$types';
import { getDb } from '$lib/server/db/client';

export const load: PageServerLoad = async ({ locals }) => {
	const db = await getDb();
	const logsRes = await db.execute(
		`SELECT id, user_id, action, target_type, target_id, detail, ip_address, created_at
		 FROM audit_logs
		 ORDER BY id DESC
		 LIMIT 30`
	);

	return {
		user: locals.user,
		signingUnlocked: locals.signingUnlocked,
		signingExpiresAt: locals.signingExpiresAt,
		auditLogs: logsRes.rows.map((r) => ({
			id: Number(r.id),
			action: String(r.action),
			targetType: r.target_type ? String(r.target_type) : null,
			targetId: r.target_id ? String(r.target_id) : null,
			detail: r.detail ? String(r.detail) : null,
			ipAddress: r.ip_address ? String(r.ip_address) : null,
			createdAt: String(r.created_at)
		}))
	};
};
