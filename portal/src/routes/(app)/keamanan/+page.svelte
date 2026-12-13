<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let passphrase = $state('');
	let statusMsg = $state('');
	let errorMsg = $state('');
	let busy = $state(false);

	async function unlock(e: SubmitEvent) {
		e.preventDefault();
		errorMsg = '';
		statusMsg = '';
		busy = true;
		try {
			const res = await fetch('/api/signing/unlock', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ passphrase })
			});
			const body = (await res.json()) as { ok?: boolean; error?: string };
			if (!res.ok || !body.ok) {
				errorMsg = body.error || 'Gagal membuka sesi signing.';
				return;
			}
			passphrase = '';
			statusMsg = 'Sesi signing dibuka selama 15 menit.';
			await invalidateAll();
		} catch {
			errorMsg = 'Gagal menghubungi server.';
		} finally {
			busy = false;
		}
	}

	async function lock() {
		errorMsg = '';
		statusMsg = '';
		await fetch('/api/signing/lock', { method: 'POST' });
		statusMsg = 'Sesi signing telah dikunci kembali.';
		await invalidateAll();
	}
</script>

<svelte:head>
	<title>Keamanan & Audit | Portal Lisensi KOS</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-bold text-slate-900 dark:text-slate-100">
			Keamanan & Log Audit
		</h1>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Status autentikasi Owner, kontrol sesi signing Zero Hot-Key, dan catatan aktivitas keamanan.
		</p>
	</div>

	<div class="grid gap-6 lg:grid-cols-2">
		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Identitas Owner & 2FA
			</h2>
			<dl class="mt-4 space-y-2.5 text-sm">
				<div class="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-slate-800">
					<dt class="text-slate-500 dark:text-slate-400">Nama</dt>
					<dd class="font-medium text-slate-900 dark:text-slate-100">{data.user?.name}</dd>
				</div>
				<div class="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-slate-800">
					<dt class="text-slate-500 dark:text-slate-400">Email</dt>
					<dd class="font-mono text-xs text-slate-900 dark:text-slate-100">{data.user?.email}</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Status 2FA TOTP</dt>
					<dd class="font-semibold text-emerald-700 dark:text-emerald-400">
						{data.user?.totpEnabled ? 'Aktif Wajib' : 'Belum Aktif'}
					</dd>
				</div>
			</dl>
		</section>

		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Kontrol Sesi Signing (15 Menit)
			</h2>
			<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
				Private key Ed25519 hanya didekripsi saat sesi signing aktif dan tidak pernah disimpan di database.
			</p>

			{#if errorMsg}
				<div
					role="alert"
					class="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
				>
					{errorMsg}
				</div>
			{/if}
			{#if statusMsg}
				<div
					role="status"
					class="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
				>
					{statusMsg}
				</div>
			{/if}

			{#if data.signingUnlocked}
				<div class="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/50">
					<p class="text-sm font-medium text-emerald-900 dark:text-emerald-200">
						Sesi signing sedang terbuka.
					</p>
					<button
						type="button"
						onclick={lock}
						class="min-h-[40px] rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
					>
						Kunci Sekarang
					</button>
				</div>
			{:else}
				<form onsubmit={unlock} class="mt-4 flex flex-col gap-3 sm:flex-row">
					<input
						type="password"
						required
						minlength={12}
						bind:value={passphrase}
						placeholder="Masukkan passphrase signing..."
						aria-label="Passphrase signing"
						class="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					/>
					<button
						type="submit"
						disabled={busy}
						class="min-h-[44px] rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
					>
						{busy ? 'Membuka...' : 'Buka Sesi'}
					</button>
				</form>
			{/if}
		</section>
	</div>

	<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
		<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
			Log Audit Terbaru (30 Entri)
		</h2>

		{#if data.auditLogs.length === 0}
			<p class="mt-3 text-sm text-slate-500 dark:text-slate-400">
				Belum ada aktivitas audit tercatat.
			</p>
		{:else}
			<div class="mt-4 overflow-x-auto">
				<table class="w-full text-left text-xs">
					<thead>
						<tr class="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
							<th class="py-2 pr-4 font-medium">Waktu (UTC)</th>
							<th class="py-2 pr-4 font-medium">Aksi</th>
							<th class="py-2 pr-4 font-medium">Target</th>
							<th class="py-2 pr-4 font-medium">IP</th>
							<th class="py-2 font-medium">Detail</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
						{#each data.auditLogs as log}
							<tr>
								<td class="py-2 pr-4 font-mono whitespace-nowrap text-slate-600 dark:text-slate-400">
									{log.createdAt.replace('T', ' ').slice(0, 19)}
								</td>
								<td class="py-2 pr-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
									{log.action}
								</td>
								<td class="py-2 pr-4 font-mono text-slate-700 dark:text-slate-300">
									{log.targetType ? `${log.targetType}:${log.targetId ?? '-'}` : '-'}
								</td>
								<td class="py-2 pr-4 font-mono text-slate-600 dark:text-slate-400">
									{log.ipAddress ?? '-'}
								</td>
								<td class="max-w-xs truncate py-2 font-mono text-slate-600 dark:text-slate-400">
									{log.detail ?? '-'}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>
