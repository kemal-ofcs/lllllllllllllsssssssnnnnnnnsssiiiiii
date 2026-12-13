import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	if (!locals.user || locals.session?.status !== 'active') {
		throw redirect(303, '/login');
	}

	return {
		user: locals.user,
		signingUnlocked: locals.signingUnlocked,
		signingExpiresAt: locals.signingExpiresAt
	};
};
