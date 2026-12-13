import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/server/db/client';
import { catatAudit } from '$lib/server/auth/audit';
import { buatBackupPenuhZip } from '$lib/server/backup/export';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.session || locals.session.status !== 'active' || !locals.user) {
		throw error(401, 'Tidak diizinkan.');
	}

	const db = await getDb();
	const backup = await buatBackupPenuhZip(db);

	await catatAudit(db, {
		userId: locals.user.id,
		action: 'backup_exported',
		targetType: 'system',
		targetId: backup.fileName,
		detail: backup.counts,
		ipAddress: locals.clientIp
	});

	return new Response(Buffer.from(backup.zipBytes), {
		headers: {
			'Content-Type': 'application/zip',
			'Content-Disposition': `attachment; filename="${backup.fileName}"`
		}
	});
};
