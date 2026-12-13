<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let submitting = $state(false);
</script>

<svelte:head>
	<title>Verifikasi 2FA | Portal Lisensi KOS</title>
</svelte:head>

<main class="flex min-h-screen items-center justify-center px-4 py-10">
	<section class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
		<div class="mb-6">
			<p class="text-xs font-semibold tracking-wider text-teal-700 uppercase dark:text-teal-400">
				Verifikasi Dua Langkah
			</p>
			<h1 class="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
				Masukkan Kode Authenticator
			</h1>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Akun: <span class="font-medium text-slate-900 dark:text-slate-200">{data.email}</span>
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
				<label for="code" class="block text-sm font-medium text-slate-700 dark:text-slate-300">
					Kode 6 Digit TOTP
				</label>
				<input
					id="code"
					name="code"
					type="text"
					inputmode="numeric"
					autocomplete="one-time-code"
					pattern={'[0-9]{3}\\s?[0-9]{3}'}
					maxlength={7}
					title="Masukkan 6 digit angka dari aplikasi authenticator"
					required
					placeholder="000000"
					class="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-center font-mono text-xl tracking-[0.3em] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
				/>
			</div>

			<button
				type="submit"
				disabled={submitting}
				class="min-h-[44px] w-full rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
			>
				{submitting ? 'Memverifikasi...' : 'Verifikasi & Masuk'}
			</button>
		</form>

		<form method="POST" action="/logout" class="mt-4">
			<button
				type="submit"
				class="min-h-[44px] w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
			>
				Batalkan & Kembali ke Login
			</button>
		</form>
	</section>
</main>
