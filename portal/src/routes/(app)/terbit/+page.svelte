<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { deteksiClipboardTeks, KATEGORI_KLIEN } from '$lib/utils/detect';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let clientMode = $state<'existing' | 'new'>(
		untrack(() => (data.clients.length === 0 ? 'new' : 'existing'))
	);
	let selectedClientId = $state(
		untrack(() => data.preselectedClientId || data.clients[0]?.id || '')
	);
	let selectedProduct = $state(
		untrack(() => data.products.find((p) => p.hasKey)?.code || data.products[0]?.code || '')
	);
	let jenis = $state<'sewa' | 'beli_putus'>('sewa');
	let hari = $state(30);
	let updateDays = $state(365);
	let isTrial = $state(false);
	let kunciMobile = $state(false);
	let extraDevices = $state('');
	let instanceWeb = $state('');
	let extraWebsites = $state('');
	let createInvoice = $state(false);
	let allowUnpaidOverride = $state(false);
	let overrideReason = $state('');
	let pasteMsg = $state('');
	let submitting = $state(false);
	let copiedResult = $state(false);
	let showPresetManager = $state(false);

	const clientDevices = $derived(
		clientMode === 'existing' ? (data.devicesByClient[selectedClientId] ?? []) : []
	);
	const desktopMobileDevices = $derived(
		clientDevices.filter((d) => d.type !== 'web_server')
	);
	const webServerDevices = $derived(
		clientDevices.filter((d) => d.type === 'web_server')
	);
	const clientWebsites = $derived(
		clientMode === 'existing' ? (data.websitesByClient[selectedClientId] ?? []) : []
	);

	function applyPreset(preset: PageData['presets'][number]) {
		jenis = preset.licenseType;
		if (preset.durationDays !== null) {
			hari = preset.durationDays;
		}
		updateDays = preset.updatesDays;
		kunciMobile = preset.kunciMobile;
		isTrial = preset.name.toLowerCase().includes('trial');
	}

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
				const curW = extraWebsites.trim();
				extraWebsites = curW ? `${curW}\n${det.websites.join('\n')}` : det.websites.join('\n');
				notes.push(`${det.websites.length} domain`);
			}
			pasteMsg = notes.length > 0 ? `Terdeteksi: ${notes.join(', ')}.` : 'Tidak ada kode perangkat/server/domain yang dikenali di clipboard.';
		} catch {
			pasteMsg = 'Izin baca clipboard ditolak browser. Tempel langsung di kolom masing-masing.';
		}
	}

	async function copyLicenseText(text: string) {
		await navigator.clipboard.writeText(text);
		copiedResult = true;
		setTimeout(() => (copiedResult = false), 2000);
	}
</script>

<svelte:head>
	<title>Terbit Cepat | Portal Lisensi KOS</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-wrap items-end justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-slate-100">
				Terbit Cepat Lisensi LIS1
			</h1>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Pilih instansi, klik preset paket, tempel kode dari WhatsApp, lalu terbitkan.
			</p>
		</div>
		<button
			type="button"
			onclick={() => (showPresetManager = !showPresetManager)}
			class="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
		>
			{showPresetManager ? 'Tutup Kelola Preset' : 'Kelola Preset'}
		</button>
	</div>

	{#if form && 'error' in form && form.error}
		<div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
			{form.error}
		</div>
	{/if}

	{#if form && 'guardrailError' in form && form.guardrailError}
		<div role="alert" class="space-y-3 rounded-2xl border border-amber-400 bg-amber-50 p-5 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100">
			<p class="font-bold">Peringatan Guardrail Anti-Bocor (Beli Putus)</p>
			<p>{form.guardrailError}</p>
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					onclick={() => {
						jenis = 'sewa';
						hari = 14;
						isTrial = true;
						allowUnpaidOverride = false;
					}}
					class="min-h-[40px] rounded-xl bg-amber-800 px-4 text-xs font-semibold text-white"
				>
					Ubah ke Trial / Sewa 14 Hari
				</button>
				<button
					type="button"
					onclick={() => (allowUnpaidOverride = true)}
					class="min-h-[40px] rounded-xl border border-amber-600 px-4 text-xs font-semibold"
				>
					Tetap Terbitkan Beli Putus (Override)
				</button>
			</div>
		</div>
	{/if}

	{#if form && 'issued' in form && form.issued}
		{@const res = form.issued}
		<section role="status" class="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 dark:border-emerald-800 dark:bg-emerald-950/60">
			<div class="flex flex-wrap items-start justify-between gap-2">
				<div>
					<p class="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
						{res.licenseCode} | {res.productCode}
					</p>
					<h2 class="mt-0.5 text-lg font-bold text-emerald-950 dark:text-emerald-100">
						Lisensi untuk {res.holderName} berhasil diterbitkan
					</h2>
					<p class="mt-1 text-xs text-emerald-900 dark:text-emerald-200">
						Jenis: {res.lisensi.jenis === 'beli_putus' ? 'Beli Putus' : 'Sewa'} |
						Berlaku: {res.lisensi.berlaku_sampai ?? 'Selamanya'} |
						Pembaruan s.d.: {res.lisensi.pembaruan_sampai}
					</p>
				</div>
			</div>

			<div class="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
				<button
					type="button"
					onclick={() => copyLicenseText(res.licenseText)}
					class="min-h-[48px] rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
				>
					{copiedResult ? 'Teks LIS1 Tersalin!' : '1. Salin Teks LIS1'}
				</button>

				{#if res.waLink}
					<a
						href={res.waLink}
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-emerald-500 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-100 dark:bg-slate-900 dark:text-emerald-200"
					>
						2. Kirim ke WA PIC
					</a>
				{:else}
					<a
						href="/klien/{res.clientId}"
						class="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-emerald-400 bg-white px-4 py-2.5 text-sm font-medium text-emerald-900 dark:bg-slate-900 dark:text-emerald-200"
					>
						2. Isi No. WA di Profil
					</a>
				{/if}

				<a
					href="/api/licenses/{res.uid}/download"
					class="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-emerald-400 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-100 dark:bg-slate-900 dark:text-emerald-200"
				>
					3. Unduh .lic
				</a>

				<a
					href="/klien/{res.clientId}"
					class="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-emerald-400 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-100 dark:bg-slate-900 dark:text-emerald-200"
				>
					4. Buka Profil Klien
				</a>
			</div>

			<pre class="mt-4 max-h-28 overflow-x-auto rounded-xl bg-white/80 p-3 font-mono text-[11px] break-all whitespace-pre-wrap text-slate-800 select-all dark:bg-slate-900 dark:text-slate-200">{res.licenseText}</pre>
		</section>
	{/if}

	{#if showPresetManager}
		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-sm font-bold text-slate-900 dark:text-slate-100">Kelola Preset Paket</h2>
			<form method="POST" action="?/createPreset" use:enhance class="mt-3 grid gap-2.5 sm:grid-cols-5">
				<input name="presetName" type="text" required placeholder="Nama preset (mis. Sewa 6 Bulan)" class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" />
				<select name="presetType" class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
					<option value="sewa">Sewa</option>
					<option value="beli_putus">Beli Putus</option>
				</select>
				<input name="presetDuration" type="number" min={1} max={3650} value={180} placeholder="Hari sewa" class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
				<button type="submit" class="min-h-[38px] rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
					Tambah Preset
				</button>
			</form>
			<div class="mt-3 flex flex-wrap gap-2">
				{#each data.presets as preset}
					<form method="POST" action="?/deletePreset" use:enhance class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700">
						<input type="hidden" name="presetId" value={preset.id} />
						<span>{preset.name}</span>
						<button type="submit" class="font-bold text-red-600 hover:underline">x</button>
					</form>
				{/each}
			</div>
		</section>
	{/if}

	<form
		method="POST"
		action="?/issue"
		use:enhance={() => {
			submitting = true;
			return async ({ update }) => {
				submitting = false;
				await update();
			};
		}}
		class="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
	>
		<!-- 1. Instansi -->
		<fieldset class="space-y-3">
			<legend class="text-sm font-bold text-slate-900 dark:text-slate-100">1. Instansi / Klien</legend>
			<div class="flex flex-wrap gap-2">
				<label class="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 px-3.5 text-xs font-medium dark:border-slate-700">
					<input type="radio" name="clientMode" value="existing" bind:group={clientMode} />
					<span>Pilih Klien Terdaftar</span>
				</label>
				<label class="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 px-3.5 text-xs font-medium dark:border-slate-700">
					<input type="radio" name="clientMode" value="new" bind:group={clientMode} />
					<span>Buat Instansi Baru</span>
				</label>
			</div>

			{#if clientMode === 'existing'}
				<select
					name="clientId"
					bind:value={selectedClientId}
					required
					class="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
				>
					{#each data.clients as c}
						<option value={c.id}>{c.name} ({c.category})</option>
					{/each}
				</select>
			{:else}
				<div class="grid gap-3 sm:grid-cols-2">
					<input name="newClientName" type="text" required placeholder="Nama instansi baru *" class="rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
					<select name="newClientCategory" class="rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
						{#each KATEGORI_KLIEN as kat}
							<option value={kat}>{kat}</option>
						{/each}
					</select>
					<input name="newClientPicName" type="text" placeholder="Nama PIC" class="rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
					<input name="newClientPicWa" type="tel" placeholder="No. WA PIC (08... / 628...)" class="rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
				</div>
			{/if}
		</fieldset>

		<!-- 2. Produk & Preset -->
		<div class="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
			<p class="text-sm font-bold text-slate-900 dark:text-slate-100">2. Produk & Paket</p>

			<div class="grid gap-3 sm:grid-cols-2">
				<div>
					<label for="t-prod" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Produk</label>
					<select id="t-prod" name="productCode" bind:value={selectedProduct} required class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
						{#each data.products as prod}
							<option value={prod.code} disabled={!prod.hasKey}>
								{prod.code} - {prod.name} {!prod.hasKey ? '(Kunci belum diimpor)' : ''}
							</option>
						{/each}
					</select>
				</div>

				<div>
					<span class="block text-xs font-medium text-slate-700 dark:text-slate-300">Preset Cepat</span>
					<div class="mt-1 flex flex-wrap gap-1.5">
						{#each data.presets as preset}
							<button
								type="button"
								onclick={() => applyPreset(preset)}
								class="min-h-[36px] rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
							>
								{preset.name}
							</button>
						{/each}
					</div>
				</div>
			</div>

			<div class="grid gap-3 sm:grid-cols-3">
				<div>
					<label for="t-jenis" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Jenis Lisensi</label>
					<select id="t-jenis" name="jenis" bind:value={jenis} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
						<option value="sewa">Sewa</option>
						<option value="beli_putus">Beli Putus</option>
					</select>
				</div>

				{#if jenis === 'sewa'}
					<div>
						<label for="t-hari" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Durasi (Hari)</label>
						<input id="t-hari" name="hari" type="number" min={1} max={3650} bind:value={hari} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
					<div>
						<label for="t-exp" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Atau Berlaku Sampai (opsional)</label>
						<input id="t-exp" name="berlakuSampai" type="date" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
				{:else}
					<div>
						<label for="t-upd" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Paket Pembaruan (Hari)</label>
						<input id="t-upd" name="updateDays" type="number" min={1} max={3650} bind:value={updateDays} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
				{/if}
			</div>

			<div class="flex flex-wrap gap-4 pt-1">
				<label class="inline-flex min-h-[36px] items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
					<input type="checkbox" name="isTrial" bind:checked={isTrial} />
					<span>Tandai status langganan sebagai Trial</span>
				</label>
				<label class="inline-flex min-h-[36px] items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
					<input type="checkbox" name="kunciMobile" bind:checked={kunciMobile} />
					<span>Kunci Mobile (HP wajib terdaftar di daftar perangkat)</span>
				</label>
			</div>
		</div>

		<!-- 3. Perangkat & Web -->
		<div class="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<p class="text-sm font-bold text-slate-900 dark:text-slate-100">3. Perangkat & Versi Web</p>
				<button
					type="button"
					onclick={pasteSmart}
					class="min-h-[38px] rounded-lg border border-teal-300 bg-teal-50 px-3 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
				>
					Tempel & Deteksi Otomatis
				</button>
			</div>

			{#if pasteMsg}
				<p class="text-xs text-teal-700 dark:text-teal-300">{pasteMsg}</p>
			{/if}

			{#if desktopMobileDevices.length > 0}
				<div>
					<p class="text-xs font-medium text-slate-600 dark:text-slate-400">Perangkat Aktif Milik Klien:</p>
					<div class="mt-1.5 grid gap-2 sm:grid-cols-2">
						{#each desktopMobileDevices as dev}
							<label class="flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-800">
								<input type="checkbox" name="selectedDevices" value={dev.code} checked />
								<span class="font-mono font-semibold">{dev.code}</span>
								{#if dev.label}
									<span class="text-slate-500">({dev.label})</span>
								{/if}
							</label>
						{/each}
					</div>
				</div>
			{/if}

			<div class="grid gap-3 sm:grid-cols-2">
				<div>
					<label for="t-extra-dev" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
						Kode Perangkat Baru (W/L/A/M-..., pisah spasi/baris)
					</label>
					<textarea id="t-extra-dev" name="extraDevices" rows={2} bind:value={extraDevices} placeholder="W-1A2B-3C4D-5E6F-7A8B" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"></textarea>
				</div>
				<div>
					<label for="t-inst" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
						Kode Instance Web (S-..., opsional)
					</label>
					<input id="t-inst" name="instanceWeb" type="text" bind:value={instanceWeb} placeholder="S-4C1D-88AA-02F3-7B19" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
					{#if webServerDevices.length > 0}
						<div class="mt-1.5 flex flex-wrap gap-1.5">
							{#each webServerDevices as srv}
								<button
									type="button"
									onclick={() => (instanceWeb = srv.code)}
									class="rounded border border-slate-200 px-2 py-0.5 font-mono text-[11px] hover:bg-slate-100 dark:border-slate-700"
								>
									Pakai {srv.code}
								</button>
							{/each}
						</div>
					{/if}
				</div>
			</div>

			{#if clientWebsites.length > 0}
				<div class="flex flex-wrap gap-2">
					{#each clientWebsites as dom}
						<label class="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs dark:border-slate-800">
							<input type="checkbox" name="selectedWebsites" value={dom} checked />
							<span class="font-mono">{dom}</span>
						</label>
					{/each}
				</div>
			{/if}

			<div>
				<label for="t-web" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
					Domain Website Baru (FQDN tanpa http://, opsional)
				</label>
				<input id="t-web" name="extraWebsites" type="text" bind:value={extraWebsites} placeholder="absensi.sekolah.sch.id" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
			</div>
		</div>

		<!-- 4. Tagihan Otomatis & Passphrase -->
		<div class="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
			<label class="inline-flex min-h-[36px] items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
				<input type="checkbox" name="createInvoice" bind:checked={createInvoice} />
				<span>Buat Tagihan / Invoice Otomatis</span>
			</label>

			{#if createInvoice}
				<div class="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
					<div>
						<label for="t-inv-amt" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Nominal Tagihan (Rp)</label>
						<input id="t-inv-amt" name="invoiceAmount" type="number" min={1000} step={1000} required placeholder="1500000" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
					<div>
						<label for="t-inv-due" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Jatuh Tempo</label>
						<input id="t-inv-due" name="invoiceDueDate" type="date" value={data.defaultDueDate} required class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
				</div>
			{/if}

			{#if allowUnpaidOverride}
				<div class="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-800 dark:bg-amber-950/40">
					<input type="hidden" name="allowUnpaidOverride" value="on" />
					<label for="t-ovr" class="block text-xs font-semibold text-amber-900 dark:text-amber-200">
						Alasan Override Beli Putus (dicatat di Audit Log) *
					</label>
					<input id="t-ovr" name="overrideReason" type="text" required minlength={5} bind:value={overrideReason} placeholder="Contoh: PO resmi instansi sudah disetujui, pelunasan H+7" class="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm dark:border-amber-700 dark:bg-slate-950" />
				</div>
			{/if}

			{#if !data.signingUnlocked}
				<div>
					<label for="t-pass" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
						Passphrase Signing (min. 12 karakter)
					</label>
					<input id="t-pass" name="passphrase" type="password" required minlength={12} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
				</div>
			{:else}
				<p class="text-xs font-medium text-emerald-700 dark:text-emerald-300">
					Sesi signing terbuka. Klik Terbitkan langsung tanpa mengetik ulang passphrase.
				</p>
			{/if}

			<button
				type="submit"
				disabled={submitting}
				class="min-h-[48px] w-full rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
			>
				{submitting ? 'Menandatangani & Menyimpan...' : 'Terbitkan Lisensi Sekarang'}
			</button>
		</div>
	</form>
</div>
