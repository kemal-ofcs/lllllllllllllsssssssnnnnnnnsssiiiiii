<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { deteksiClipboardTeks } from '$lib/utils/detect';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let modeDurasi = $state<'hari' | 'tanggal' | 'revisi'>('hari');
	let hari = $state(untrack(() => (data.oldLicense.jenis === 'beli_putus' ? 365 : 30)));
	let berlakuSampai = $state('');
	let kunciMobile = $state(untrack(() => data.oldLicense.kunci_mobile));
	let extraDevices = $state('');
	let instanceWeb = $state(untrack(() => data.oldLicense.instance_web ?? ''));
	let websitesText = $state(untrack(() => (data.oldLicense.website ?? []).join('\n')));
	let pasteMsg = $state('');
	let submitting = $state(false);
	let copied = $state(false);

	const allSelectableDevices = $derived.by(() => {
		const map = new Map<string, string | null>();
		for (const code of data.oldLicense.perangkat) {
			map.set(code, null);
		}
		for (const d of data.clientDevices) {
			if (d.type !== 'web_server') {
				map.set(d.code, d.label);
			}
		}
		return [...map.entries()].map(([code, label]) => ({
			code,
			label,
			checked: data.oldLicense.perangkat.includes(code)
		}));
	});

	async function pasteSmart() {
		pasteMsg = '';
		try {
			const clip = await navigator.clipboard.readText();
			const det = deteksiClipboardTeks(clip);
			const notes: string[] = [];
			if (det.deviceCodes.length > 0) {
				const cur = extraDevices.trim();
				extraDevices = cur ? `${cur}\n${det.deviceCodes.join('\n')}` : det.deviceCodes.join('\n');
				notes.push(`${det.deviceCodes.length} perangkat`);
			}
			if (det.instanceWeb) {
				instanceWeb = det.instanceWeb;
				notes.push(`instance ${det.instanceWeb}`);
			}
			if (det.websites.length > 0) {
				const curW = websitesText.trim();
				websitesText = curW ? `${curW}\n${det.websites.join('\n')}` : det.websites.join('\n');
				notes.push(`${det.websites.length} domain`);
			}
			pasteMsg = notes.length > 0 ? `Terdeteksi: ${notes.join(', ')}.` : 'Tidak ada kode yang dikenali di clipboard.';
		} catch {
			pasteMsg = 'Izin baca clipboard ditolak browser.';
		}
	}

	async function copyText(t: string) {
		await navigator.clipboard.writeText(t);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<svelte:head>
	<title>Perpanjang {data.oldLicense.id} | Portal Lisensi KOS</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<a href="/klien/{data.clientId}" class="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
			Kembali ke Profil {data.clientName}
		</a>
		<h1 class="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
			Perpanjang / Revisi {data.oldLicense.id}
		</h1>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Produk: {data.productName} ({data.oldLicense.produk}) | Jenis: {data.oldLicense.jenis === 'beli_putus' ? 'Beli Putus' : 'Sewa'}
		</p>
	</div>

	{#if data.isLegacyDuplicate}
		<div role="alert" class="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
			<p class="font-bold">Arsip Nomor Ganda Historis</p>
			<p class="mt-1">
				Lisensi {data.oldLicense.id} memiliki nomor ganda pada arsip lama sehingga tidak dapat diperpanjang langsung. Terbitkan lisensi baru untuk instansi ini melalui Terbit Cepat.
			</p>
			<a
				href="/terbit?clientId={data.clientId}"
				class="mt-3 inline-flex min-h-[40px] items-center rounded-xl bg-amber-800 px-4 text-xs font-semibold text-white"
			>
				Buka Terbit Cepat untuk {data.clientName}
			</a>
		</div>
	{/if}

	{#if form && 'error' in form && form.error}
		<div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
			{form.error}
		</div>
	{/if}

	{#if form && 'renewed' in form && form.renewed}
		{@const res = form.renewed}
		<section role="status" class="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 dark:border-emerald-800 dark:bg-emerald-950/60">
			<p class="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">{res.licenseCode}</p>
			<h2 class="mt-0.5 text-lg font-bold text-emerald-950 dark:text-emerald-100">
				Lisensi perpanjangan berhasil diterbitkan
			</h2>
			<p class="mt-1 text-xs text-emerald-900 dark:text-emerald-200">
				Berlaku sampai: {res.lisensi.berlaku_sampai ?? 'Selamanya'} | Pembaruan sampai: {res.lisensi.pembaruan_sampai}
			</p>
			<div class="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
				<button type="button" onclick={() => copyText(res.licenseText)} class="min-h-[46px] rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white">
					{copied ? 'Tersalin!' : 'Salin Teks LIS1'}
				</button>
				{#if res.waLink}
					<a href={res.waLink} target="_blank" rel="noopener noreferrer" class="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-emerald-500 bg-white px-4 text-sm font-semibold text-emerald-900 dark:bg-slate-900 dark:text-emerald-200">
						Kirim ke WA PIC
					</a>
				{/if}
				<a href="/api/licenses/{res.uid}/download" class="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-emerald-400 bg-white px-4 text-sm font-semibold text-emerald-900 dark:bg-slate-900 dark:text-emerald-200">
					Unduh .lic
				</a>
				<a href="/klien/{res.clientId}" class="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-emerald-400 bg-white px-4 text-sm font-semibold text-emerald-900 dark:bg-slate-900 dark:text-emerald-200">
					Profil Klien
				</a>
			</div>
		</section>
	{/if}

	{#if !data.isLegacyDuplicate}
		<div class="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-900/60">
			<p class="font-semibold text-slate-800 dark:text-slate-200">Lisensi Sebelumnya ({data.oldLicense.id})</p>
			<p class="mt-1 text-slate-600 dark:text-slate-400">
				Terbit: {data.oldLicense.terbit} | Berlaku sampai: {data.oldLicense.berlaku_sampai ?? 'Selamanya'} | Pembaruan sampai: {data.oldLicense.pembaruan_sampai}
			</p>
		</div>

		<form
			method="POST"
			use:enhance={() => {
				submitting = true;
				return async ({ update }) => {
					submitting = false;
					await update();
				};
			}}
			class="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
		>
			<fieldset class="space-y-3">
				<legend class="text-sm font-bold text-slate-900 dark:text-slate-100">
					1. Durasi Perpanjangan
				</legend>
				<div class="flex flex-wrap gap-2">
					<label class="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-medium dark:border-slate-700">
						<input type="radio" name="modeDurasi" value="hari" bind:group={modeDurasi} />
						<span>{data.oldLicense.jenis === 'beli_putus' ? 'Perpanjang Paket Pembaruan (Hari)' : 'Tambah Durasi Sewa (Hari)'}</span>
					</label>
					{#if data.oldLicense.jenis === 'sewa'}
						<label class="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-medium dark:border-slate-700">
							<input type="radio" name="modeDurasi" value="tanggal" bind:group={modeDurasi} />
							<span>Tanggal Berlaku Eksplisit</span>
						</label>
					{/if}
					<label class="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-medium dark:border-slate-700">
						<input type="radio" name="modeDurasi" value="revisi" bind:group={modeDurasi} />
						<span>Revisi Perangkat / Web Saja (Tanggal Tetap)</span>
					</label>
				</div>

				{#if modeDurasi === 'hari'}
					<div class="max-w-xs">
						<label for="r-hari" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Jumlah Hari</label>
						<input id="r-hari" name="hari" type="number" min={1} max={3650} required bind:value={hari} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
				{:else if modeDurasi === 'tanggal'}
					<div class="max-w-xs">
						<label for="r-tgl" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Berlaku Sampai</label>
						<input id="r-tgl" name="berlakuSampai" type="date" required bind:value={berlakuSampai} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
				{/if}
			</fieldset>

			<div class="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<p class="text-sm font-bold text-slate-900 dark:text-slate-100">2. Perangkat & Versi Web</p>
					<button type="button" onclick={pasteSmart} class="min-h-[36px] rounded-lg border border-teal-300 bg-teal-50 px-3 text-xs font-semibold text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200">
						Tempel & Deteksi Otomatis
					</button>
				</div>
				{#if pasteMsg}<p class="text-xs text-teal-700 dark:text-teal-300">{pasteMsg}</p>{/if}

				{#if allSelectableDevices.length > 0}
					<div class="grid gap-2 sm:grid-cols-2">
						{#each allSelectableDevices as dev}
							<label class="flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-800">
								<input type="checkbox" name="selectedDevices" value={dev.code} checked={dev.checked} />
								<span class="font-mono font-semibold">{dev.code}</span>
								{#if dev.label}<span class="text-slate-500">({dev.label})</span>{/if}
							</label>
						{/each}
					</div>
				{/if}

				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<label for="r-extra" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Tambah Kode Perangkat Baru</label>
						<textarea id="r-extra" name="extraDevices" rows={2} bind:value={extraDevices} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"></textarea>
					</div>
					<div>
						<label for="r-inst" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Instance Web (S-...)</label>
						<input id="r-inst" name="instanceWeb" type="text" bind:value={instanceWeb} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
					</div>
				</div>

				<div>
					<label for="r-web" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Daftar Website (satu per baris atau spasi)</label>
					<textarea id="r-web" name="websites" rows={2} bind:value={websitesText} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"></textarea>
				</div>

				<label class="inline-flex min-h-[36px] items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
					<input type="checkbox" name="kunciMobile" bind:checked={kunciMobile} />
					<span>Kunci Mobile (HP wajib terdaftar)</span>
				</label>
			</div>

			<div class="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
				{#if !data.signingUnlocked}
					<div>
						<label for="r-pass" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Passphrase Signing</label>
						<input id="r-pass" name="passphrase" type="password" required minlength={12} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
				{/if}

				<button type="submit" disabled={submitting} class="min-h-[48px] w-full rounded-xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600">
					{submitting ? 'Memproses...' : 'Terbitkan Lisensi Perpanjangan'}
				</button>
			</div>
		</form>
	{/if}
</div>
