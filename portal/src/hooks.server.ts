import { redirect, type Handle } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import {
	clearSessionCookie,
	SESSION_COOKIE,
	validateSession
} from '$lib/server/auth/session';
import {
	clearSigningUnlockCookie,
	readSigningUnlockStatus
} from '$lib/server/license/unlock';

const PUBLIC_PATHS = ['/manifest.webmanifest', '/icon.svg'];

export const handle: Handle = async ({ event, resolve }) => {
	const { pathname } = event.url;

	if (
		PUBLIC_PATHS.includes(pathname) ||
		pathname.startsWith('/api/v1/') ||
		(pathname.startsWith('/api/cron/') && event.request.method === 'GET')
	) {
		return resolve(event);
	}

	const db = await getDb();
	const ownerCountRes = await db.execute(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'owner'`);
	const hasOwner = Number(ownerCountRes.rows[0]?.cnt ?? 0) > 0;

	let clientIp = '127.0.0.1';
	try {
		clientIp = event.getClientAddress();
	} catch {
		clientIp = event.request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
	}

	event.locals.hasOwner = hasOwner;
	event.locals.clientIp = clientIp;
	event.locals.user = null;
	event.locals.session = null;
	event.locals.signingUnlocked = false;
	event.locals.signingExpiresAt = null;

	const token = event.cookies.get(SESSION_COOKIE);
	if (token) {
		const validated = await validateSession(db, token);
		if (validated) {
			event.locals.user = validated.user;
			event.locals.session = validated.session;
			if (validated.session.status === 'active') {
				const unlock = readSigningUnlockStatus(event.cookies, validated.session.id);
				event.locals.signingUnlocked = unlock.unlocked;
				event.locals.signingExpiresAt = unlock.expiresAt;
			}
		} else {
			clearSessionCookie(event.cookies);
			clearSigningUnlockCookie(event.cookies);
		}
	}

	if (!hasOwner) {
		if (pathname !== '/setup') {
			throw redirect(303, '/setup');
		}
		return resolve(event);
	}

	if (pathname === '/setup') {
		throw redirect(303, event.locals.session?.status === 'active' ? '/' : '/login');
	}

	if (pathname === '/logout') {
		return resolve(event);
	}

	if (!event.locals.session) {
		if (pathname !== '/login') {
			throw redirect(303, '/login');
		}
		return resolve(event);
	}

	if (event.locals.session.status === 'pending_2fa') {
		if (pathname !== '/login/2fa') {
			throw redirect(303, '/login/2fa');
		}
		return resolve(event);
	}

	if (pathname === '/login' || pathname === '/login/2fa') {
		throw redirect(303, '/');
	}

	return resolve(event);
};
