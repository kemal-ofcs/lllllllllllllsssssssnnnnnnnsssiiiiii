import type { Client } from '@libsql/client';

export type AuditEntry = {
	userId?: string | null;
	action: string;
	targetType?: string | null;
	targetId?: string | null;
	detail?: Record<string, unknown> | string | null;
	ipAddress?: string | null;
};

export async function catatAudit(db: Client, entry: AuditEntry): Promise<void> {
	const detailText =
		entry.detail === undefined || entry.detail === null
			? null
			: typeof entry.detail === 'string'
				? entry.detail
				: JSON.stringify(entry.detail);

	await db.execute({
		sql: `INSERT INTO audit_logs (user_id, action, target_type, target_id, detail, ip_address, created_at)
		      VALUES (?, ?, ?, ?, ?, ?, ?)`,
		args: [
			entry.userId ?? null,
			entry.action,
			entry.targetType ?? null,
			entry.targetId ?? null,
			detailText,
			entry.ipAddress ?? null,
			new Date().toISOString()
		]
	});
}
