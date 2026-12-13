import type { AuthSession, AuthUser } from '$lib/server/auth/session';

declare global {
	namespace App {
		interface Locals {
			user: AuthUser | null;
			session: AuthSession | null;
			signingUnlocked: boolean;
			signingExpiresAt: number | null;
			hasOwner: boolean;
			clientIp: string;
		}
	}
}

export {};
