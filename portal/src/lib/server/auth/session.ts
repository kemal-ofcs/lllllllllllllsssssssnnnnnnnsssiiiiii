import crypto from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import type { Client } from '@libsql/client';

export const SESSION_COOKIE = 'kos_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PENDING_2FA_TTL_MS = 10 * 60 * 1000;

export type AuthUser = {
	id: string;
	email: string;
	name: string;
	role: string;
	totpEnabled: boolean;
};

export type AuthSession = {
	id: string;
	userId: string;
	status: 'pending_2fa' | 'active';
	expiresAt: string;
};

function hashToken(token: string): string {
	return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export async function createSession(
	db: Client,
	opts: {
		userId: string;
		status: 'pending_2fa' | 'active';
		ipAddress?: string | null;
		userAgent?: string | null;
	}
): Promise<{ token: string; session: AuthSession }> {
	const token = crypto.randomBytes(32).toString('base64url');
	const id = crypto.randomUUID();
	const now = new Date();
	const ttl = opts.status === 'pending_2fa' ? PENDING_2FA_TTL_MS : SESSION_TTL_MS;
	const expiresAt = new Date(now.getTime() + ttl).toISOString();

	await db.execute({
		sql: `INSERT INTO sessions (id, user_id, token_hash, status, ip_address, user_agent, expires_at, created_at)
		      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		args: [
			id,
			opts.userId,
			hashToken(token),
			opts.status,
			opts.ipAddress ?? null,
			opts.userAgent ?? null,
			expiresAt,
			now.toISOString()
		]
	});

	return {
		token,
		session: {
			id,
			userId: opts.userId,
			status: opts.status,
			expiresAt
		}
	};
}

export async function validateSession(
	db: Client,
	token: string
): Promise<{ user: AuthUser; session: AuthSession } | null> {
	const tokenHash = hashToken(token);
	const res = await db.execute({
		sql: `SELECT s.id AS session_id, s.user_id, s.status, s.expires_at,
		             u.email, u.name, u.role, u.totp_enabled
		      FROM sessions s
		      JOIN users u ON u.id = s.user_id
		      WHERE s.token_hash = ?`,
		args: [tokenHash]
	});

	const row = res.rows[0];
	if (!row) return null;

	const expiresAt = String(row.expires_at);
	if (Date.parse(expiresAt) <= Date.now()) {
		await db.execute({ sql: `DELETE FROM sessions WHERE id = ?`, args: [String(row.session_id)] });
		return null;
	}

	const status = String(row.status) === 'active' ? 'active' : 'pending_2fa';
	return {
		session: {
			id: String(row.session_id),
			userId: String(row.user_id),
			status,
			expiresAt
		},
		user: {
			id: String(row.user_id),
			email: String(row.email),
			name: String(row.name),
			role: String(row.role),
			totpEnabled: Number(row.totp_enabled) === 1
		}
	};
}

export async function promoteSessionAfter2fa(db: Client, sessionId: string): Promise<string> {
	const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
	await db.execute({
		sql: `UPDATE sessions SET status = 'active', expires_at = ? WHERE id = ?`,
		args: [expiresAt, sessionId]
	});
	return expiresAt;
}

export async function destroySession(db: Client, sessionId: string): Promise<void> {
	await db.execute({
		sql: `DELETE FROM sessions WHERE id = ?`,
		args: [sessionId]
	});
}

export function setSessionCookie(
	cookies: Cookies,
	token: string,
	isSecure: boolean,
	isPending2fa = false
): void {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: isSecure,
		maxAge: isPending2fa ? Math.floor(PENDING_2FA_TTL_MS / 1000) : Math.floor(SESSION_TTL_MS / 1000)
	});
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}
