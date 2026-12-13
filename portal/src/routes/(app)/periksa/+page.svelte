<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();

	let licenseText = $state(untrack(() => (form && 'rawText' in form ? (form.rawText ?? '') : '')));
	let checking = $state(false);
	let clipMsg = $state('');

	async function pasteClipboard() {
		clipMsg = '';
		try {
			const clip = await navigator.clipboard.readText();
			if (!clip.trim()) {
				clipMsg = 'Clipboard kosong.';
				return;
			}
			licenseText = clip.trim();
		} catch {
			clipMsg = 'Izin baca clipboard ditolak browser. Tempel manual ke kotak teks.';
		}
	}
</script>

<svelte:head>
	<title>Periksa Lisensi | Portal Lisensi KOS</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-bold text-slate-900 dark:text-slate-100">
			Pemeriksa & Dekoder Lisensi
		</h1>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Verifikasi tanda tangan Ed25519 token LIS1 atau directive LDIR1 terhadap seluruh produk terdaftar dan cocokkan dengan database klien.
		</p>
	</div>

	{#if form && 'error' in form && form.error}
		<div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
			{form.error}
		</div>
	{/if}

	<form
		method="POST"
		enctype="multipart/form-data"
		use:enhance={() => {
			checking = true;
			return async ({ update }) => {
				checking = false;
				await update();
			};
		}}
		class="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
	>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<label for="p-text" class="text-sm font-semibold text-slate-800 dark:text-slate-200">
				Tempel Teks LIS1 / LDIR1
			</label>
			<button
				type="button"
				onclick={pasteClipboard}
				class="min-h-[36px] rounded-lg border border-teal-300 bg-teal-50 px-3 text-xs font-semibold text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
			>
				Tempel dari Clipboard
			</button>
		</div>

		{#if clipMsg}
			<p class="text-xs text-amber-700 dark:text-amber-300">{clipMsg}</p>
		{/if}

		<textarea
			id="p-text"
			name="licenseText"
			rows={4}
			bind:value={licenseText}
			placeholder="LIS1.eyJ2Ijox..."
			class="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
		></textarea>

		<div>
			<label for="p-file" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
				Atau Unggah Berkas .lic
			</label>
			<input
				id="p-file"
				name="licenseFile"
				type="file"
				accept=".lic,.txt"
				class="mt-1 block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-800 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-200"
			/>
		</div>

		<button
			type="submit"
			disabled={checking}
			class="min-h-[44px] rounded-xl bg-teal-700 px-6 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
		>
			{checking ? 'Memverifikasi...' : 'Periksa Tanda Tangan & Isi'}
		</button>
	</form>

	{#if form && 'decoded' in form && form.decoded}
		{@const dec = form.decoded}
		<section class="space-y-4 rounded-2xl border border-emerald-300 bg-white p-5 dark:border-emerald-800 dark:bg-slate-900">
			<div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
				<div>
					<span class="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
						Tanda Tangan Ed25519 Sah ({dec.kind})
					</span>
					<h2 class="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100">
						{dec.productName} ({dec.productCode})
					</h2>
				</div>

				{#if dec.dbMatch}
					<div class="flex flex-wrap gap-2">
						<a
							href="/klien/{dec.dbMatch.clientId}"
							class="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
						>
							Buka Profil {dec.dbMatch.clientName}
						</a>
						{#if dec.kind === 'LIS1' && !dec.dbMatch.isLegacyDuplicate}
							<a
								href="/lisensi/{dec.dbMatch.uid}/perpanjang"
								class="inline-flex min-h-[40px] items-center rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600"
							>
								Perpanjang dari Lisensi Ini
							</a>
						{/if}
					</div>
				{/if}
			</div>

			{#if dec.kind === 'LIS1'}
				{@const lic = dec.lisensi}
				<dl class="grid gap-3 text-sm sm:grid-cols-2">
					<div>
						<dt class="text-xs text-slate-500">ID Lisensi</dt>
						<dd class="font-mono font-bold">{lic.id}</dd>
					</div>
					<div>
						<dt class="text-xs text-slate-500">Pemegang</dt>
						<dd class="font-semibold">{lic.pemegang}</dd>
					</div>
					<div>
						<dt class="text-xs text-slate-500">Jenis & Status Berlaku</dt>
						<dd>{lic.jenis === 'beli_putus' ? 'Beli Putus' : 'Sewa'} ({dec.validityState})</dd>
					</div>
					<div>
						<dt class="text-xs text-slate-500">Tanggal Terbit / Berlaku / Update</dt>
						<dd class="font-mono text-xs">
							{lic.terbit} | {lic.berlaku_sampai ?? 'Selamanya'} | Update s.d. {lic.pembaruan_sampai}
						</dd>
					</div>
					<div>
						<dt class="text-xs text-slate-500">Perangkat ({lic.perangkat.length}) | Kunci Mobile</dt>
						<dd class="font-mono text-xs">
							{lic.perangkat.length ? lic.perangkat.join(', ') : 'Tidak dikunci'} (kunci_mobile: {lic.kunci_mobile})
						</dd>
					</div>
					<div>
						<dt class="text-xs text-slate-500">Versi Web</dt>
						<dd class="font-mono text-xs">
							{lic.instance_web ? `${lic.instance_web} (${(lic.website ?? []).join(', ') || 'domain apa pun'})` : 'Tidak aktif'}
						</dd>
					</div>
				</dl>
			{:else}
				{@const dir = dec.directive}
				<dl class="grid gap-3 text-sm sm:grid-cols-2">
					<div>
						<dt class="text-xs text-slate-500">License ID & Seq</dt>
						<dd class="font-mono font-bold">{dir.license_id} (seq #{dir.seq})</dd>
					</div>
					<div>
						<dt class="text-xs text-slate-500">Aksi</dt>
						<dd class="font-mono font-bold uppercase">{dir.action}</dd>
					</div>
					<div>
						<dt class="text-xs text-slate-500">Issued At / Due Date</dt>
						<dd class="font-mono text-xs">{dir.issued_at} | {dir.due_date ?? '-'}</dd>
					</div>
					<div>
						<dt class="text-xs text-slate-500">Pesan</dt>
						<dd>{dir.message ?? '-'}</dd>
					</div>
				</dl>
			{/if}
		</section>
	{/if}
</div>
