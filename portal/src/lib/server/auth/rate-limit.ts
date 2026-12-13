import type { Client } from '@libsql/client';

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 15 * 60 * 1000;

export type RateLimitStatus = {
	allowed: boolean;
	remainingAttempts: number;
	blockedUntil: string | null;
	retryAfterSeconds: number;
};

export async function checkLoginRateLimit(
	db: Client,
	key: string,
	nowMs = Date.now()
): Promise<RateLimitStatus> {
	const res = await db.execute({
		sql: `SELECT attempts, first_attempt_at, blocked_until FROM login_rate_limits WHERE key = ?`,
		args: [key]
	});

	const row = res.rows[0];
	if (!row) {
		return {
			allowed: true,
			remainingAttempts: MAX_ATTEMPTS,
			blockedUntil: null,
			retryAfterSeconds: 0
		};
	}

	const blockedUntilStr = row.blocked_until ? String(row.blocked_until) : null;
	if (blockedUntilStr) {
		const blockedMs = Date.parse(blockedUntilStr);
		if (Number.isFinite(blockedMs) && blockedMs > nowMs) {
			return {
				allowed: false,
				remainingAttempts: 0,
				blockedUntil: blockedUntilStr,
				retryAfterSeconds: Math.ceil((blockedMs - nowMs) / 1000)
			};
		}
		await db.execute({ sql: `DELETE FROM login_rate_limits WHERE key = ?`, args: [key] });
		return {
			allowed: true,
			remainingAttempts: MAX_ATTEMPTS,
			blockedUntil: null,
			retryAfterSeconds: 0
		};
	}

	const firstAttemptMs = Date.parse(String(row.first_attempt_at));
	if (!Number.isFinite(firstAttemptMs) || nowMs - firstAttemptMs > WINDOW_MS) {
		await db.execute({ sql: `DELETE FROM login_rate_limits WHERE key = ?`, args: [key] });
		return {
			allowed: true,
			remainingAttempts: MAX_ATTEMPTS,
			blockedUntil: null,
			retryAfterSeconds: 0
		};
	}

	const attempts = Number(row.attempts ?? 0);
	return {
		allowed: true,
		remainingAttempts: Math.max(0, MAX_ATTEMPTS - attempts),
		blockedUntil: null,
		retryAfterSeconds: 0
	};
}

export async function recordLoginFailure(
	db: Client,
	key: string,
	nowMs = Date.now()
): Promise<RateLimitStatus> {
	const current = await checkLoginRateLimit(db, key, nowMs);
	if (!current.allowed) return current;

	const res = await db.execute({
		sql: `SELECT attempts, first_attempt_at FROM login_rate_limits WHERE key = ?`,
		args: [key]
	});
	const row = res.rows[0];
	const nowIso = new Date(nowMs).toISOString();

	if (!row) {
		await db.execute({
			sql: `INSERT INTO login_rate_limits (key, attempts, first_attempt_at, blocked_until)
			      VALUES (?, 1, ?, NULL)`,
			args: [key, nowIso]
		});
		return {
			allowed: true,
			remainingAttempts: MAX_ATTEMPTS - 1,
			blockedUntil: null,
			retryAfterSeconds: 0
		};
	}

	const attempts = Number(row.attempts ?? 0) + 1;
	const blockedUntil = attempts >= MAX_ATTEMPTS ? new Date(nowMs + BLOCK_MS).toISOString() : null;

	await db.execute({
		sql: `UPDATE login_rate_limits SET attempts = ?, blocked_until = ? WHERE key = ?`,
		args: [attempts, blockedUntil, key]
	});

	if (blockedUntil) {
		return {
			allowed: false,
			remainingAttempts: 0,
			blockedUntil,
			retryAfterSeconds: Math.ceil(BLOCK_MS / 1000)
		};
	}

	return {
		allowed: true,
		remainingAttempts: Math.max(0, MAX_ATTEMPTS - attempts),
		blockedUntil: null,
		retryAfterSeconds: 0
	};
}

export async function resetLoginRateLimit(db: Client, key: string): Promise<void> {
	await db.execute({
		sql: `DELETE FROM login_rate_limits WHERE key = ?`,
		args: [key]
	});
}
