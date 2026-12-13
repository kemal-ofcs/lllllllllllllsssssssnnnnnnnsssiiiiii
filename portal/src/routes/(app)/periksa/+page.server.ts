import { fail } from '@sveltejs/kit';
import type { Actions } from './$types';
import { getDb } from '$lib/server/db/client';
import { periksaTeksDenganDb } from '$lib/server/license/decode';

export const actions: Actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const textInput = String(form.get('licenseText') ?? '').trim();
		const file = form.get('licenseFile');

		let rawText = textInput;
		if (file instanceof File && file.size > 0) {
			rawText = await file.text();
		}

		const db = await getDb();
		try {
			const decoded = await periksaTeksDenganDb(db, rawText);
			return { decoded, rawText };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Gagal memeriksa teks lisensi.',
				rawText
			});
		}
	}
};
