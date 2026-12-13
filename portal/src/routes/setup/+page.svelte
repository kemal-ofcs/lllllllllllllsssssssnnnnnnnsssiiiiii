<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let submitting = $state(false);
</script>

<svelte:head>
	<title>Aktivasi Owner | Portal Lisensi KOS</title>
</svelte:head>

<main class="flex min-h-screen items-center justify-center px-4 py-10">
	<section class="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
		<div class="mb-6 border-b border-slate-200 pb-5 dark:border-slate-800">
			<p class="text-xs font-semibold tracking-wider text-teal-700 uppercase dark:text-teal-400">
				Kemal Office Studio
			</p>
			<h1 class="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
				Aktivasi Akun Owner Pertama Kali
			</h1>
			<p class="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
				Portal ini menggunakan arsitektur Single Owner dengan wajib 2FA TOTP untuk menjaga akses penerbitan lisensi.
			</p>
		</div>

		{#if form?.error}
			<div
				role="alert"
				class="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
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
			class="grid gap-6 md:grid-cols-2"
		>
			<div class="space-y-4">
				<div>
					<label for="name" class="block text-sm font-medium text-slate-700 dark:text-slate-300">
						Nama Lengkap
					</label>
					<input
						id="name"
						name="name"
						type="text"
						required
						value={form?.name ?? ''}
						placeholder="Nama pemilik portal"
						class="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					/>
				</div>

				<div>
					<label for="email" class="block text-sm font-medium text-slate-700 dark:text-slate-300">
						Email Login
					</label>
					<input
						id="email"
						name="email"
						type="email"
						required
						value={form?.email ?? ''}
						placeholder="owner@domain.com"
						class="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					/>
				</div>

				<div>
					<label for="password" class="block text-sm font-medium text-slate-700 dark:text-slate-300">
						Kata Sandi (min. 10 karakter)
					</label>
					<input
						id="password"
						name="password"
						type="password"
						required
						minlength={10}
						class="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					/>
				</div>

				<div>
					<label for="confirmPassword" class="block text-sm font-medium text-slate-700 dark:text-slate-300">
						Ulangi Kata Sandi
					</label>
					<input
						id="confirmPassword"
						name="confirmPassword"
						type="password"
						required
						minlength={10}
						class="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					/>
				</div>
			</div>

			<div class="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
				<div>
					<h2 class="text-sm font-semibold text-slate-900 dark:text-slate-100">
						Pindai QR 2FA Authenticator
					</h2>
					<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
						Gunakan Google Authenticator, Aegis, atau 1Password untuk memindai kode berikut.
					</p>
					<div class="mt-3 flex justify-center rounded-lg bg-white p-3">
						<img
							src={data.qrDataUrl}
							alt="QR Code aktivasi 2FA TOTP"
							width="180"
							height="180"
							class="h-[180px] w-[180px]"
						/>
					</div>
					<div class="mt-2.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-center font-mono text-xs text-slate-700 select-all dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
						{data.totpSecret}
					</div>
				</div>

				<div class="mt-4">
					<label for="totpCode" class="block text-sm font-medium text-slate-700 dark:text-slate-300">
						Kode Verifikasi 6 Digit
					</label>
					<input
						id="totpCode"
						name="totpCode"
						type="text"
						inputmode="numeric"
						autocomplete="one-time-code"
						pattern={'[0-9]{3}\\s?[0-9]{3}'}
						maxlength={7}
						title="Masukkan 6 digit angka dari aplikasi authenticator"
						required
						placeholder="000000"
						class="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-center font-mono text-base tracking-widest text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
					/>
				</div>
			</div>

			<div class="md:col-span-2">
				<button
					type="submit"
					disabled={submitting}
					class="min-h-[44px] w-full rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
				>
					{submitting ? 'Menyimpan akun...' : 'Aktifkan Akun Owner & Masuk'}
				</button>
			</div>
		</form>
	</section>
</main>
