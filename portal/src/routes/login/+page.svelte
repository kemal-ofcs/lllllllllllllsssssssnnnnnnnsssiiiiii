<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();
	let submitting = $state(false);
</script>

<svelte:head>
	<title>Masuk | Portal Lisensi KOS</title>
</svelte:head>

<main class="flex min-h-screen items-center justify-center px-4 py-10">
	<section class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
		<div class="mb-6">
			<p class="text-xs font-semibold tracking-wider text-teal-700 uppercase dark:text-teal-400">
				Kemal Office Studio
			</p>
			<h1 class="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
				Masuk Portal Lisensi
			</h1>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Masukkan email dan kata sandi Owner untuk melanjutkan ke verifikasi 2FA.
			</p>
		</div>

		{#if form?.error}
			<div
				role="alert"
				class="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
			>
				{form.error}
			</div>
		{/if}

		<form
			method="POST"
			use:enhance={() => {
				submitting = true;
				return async ({ update }) => {
					submitting = false;
					await update();
				};
			}}
			class="space-y-4"
		>
			<div>
				<label for="email" class="block text-sm font-medium text-slate-700 dark:text-slate-300">
					Email
				</label>
				<input
					id="email"
					name="email"
					type="email"
					required
					autocomplete="username"
					value={form?.email ?? ''}
					placeholder="owner@domain.com"
					class="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
				/>
			</div>

			<div>
				<label for="password" class="block text-sm font-medium text-slate-700 dark:text-slate-300">
					Kata Sandi
				</label>
				<input
					id="password"
					name="password"
					type="password"
					required
					autocomplete="current-password"
					class="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
				/>
			</div>

			<button
				type="submit"
				disabled={submitting}
				class="min-h-[44px] w-full rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
			>
				{submitting ? 'Memeriksa...' : 'Lanjut ke 2FA'}
			</button>
		</form>
	</section>
</main>
