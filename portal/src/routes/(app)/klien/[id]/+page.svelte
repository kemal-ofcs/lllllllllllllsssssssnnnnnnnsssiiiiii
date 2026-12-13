<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		deteksiClipboardTeks,
		formatRupiah,
		KATEGORI_KLIEN,
		STATUS_LANGGANAN
	} from '$lib/utils/detect';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let editOpen = $state(false);
	let copiedCode = $state<string | null>(null);
	let newDeviceCode = $state('');
	let newDeviceLabel = $state('');
	let newDomain = $state('');
	let pasteInfo = $state('');

	async function copyText(id: string, value: string) {
		await navigator.clipboard.writeText(value);
		copiedCode = id;
		setTimeout(() => {
			if (copiedCode === id) copiedCode = null;
		}, 2000);
	}

	async function pasteAndDetect() {
		pasteInfo = '';
		try {
			const clip = await navigator.clipboard.readText();
			const detected = deteksiClipboardTeks(clip);
			if (detected.deviceCodes[0]) {
				newDeviceCode = detected.deviceCodes[0];
				pasteInfo = `Terdeteksi kode perangkat: ${detected.deviceCodes[0]}`;
			} else if (detected.instanceWeb) {
				newDeviceCode = detected.instanceWeb;
				pasteInfo = `Terdeteksi instance server Web: ${detected.instanceWeb}`;
			} else if (detected.websites[0]) {
				newDomain = detected.websites[0];
				pasteInfo = `Terdeteksi domain website: ${detected.websites[0]}`;
			} else {
				pasteInfo = 'Clipboard tidak memuat kode perangkat (W/L/A/M/S) atau domain valid.';
			}
		} catch {
			pasteInfo = 'Izin baca clipboard ditolak browser. Tempel manual pada kolom di bawah.';
		}
	}
</script>

<svelte:head>
	<title>{data.client.name} | Portal Lisensi KOS</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
		<div>
			<a href="/klien" class="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
				Kembali ke Daftar Klien
			</a>
			<h1 class="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
				{data.client.name}
			</h1>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				{data.client.category}
				{#if data.client.city} | {data.client.city}{/if}
				{#if data.client.picName} | PIC: {data.client.picName}{/if}
				{#if data.client.picWa} ({data.client.picWa}){/if}
			</p>
		</div>

		<div class="flex flex-wrap gap-2">
			{#if data.client.waLink}
				<a
					href={data.client.waLink}
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex min-h-[42px] items-center rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
				>
					Hubungi WA PIC
				</a>
			{/if}
			<button
				type="button"
				onclick={() => (editOpen = !editOpen)}
				class="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
			>
				{editOpen ? 'Tutup Edit' : 'Edit Profil'}
			</button>
			<a
				href="/terbit?clientId={data.client.id}"
				class="inline-flex min-h-[42px] items-center rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600"
			>
				+ Terbitkan Lisensi Baru
			</a>
		</div>
	</div>

	{#if form?.error}
		<div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
			{form.error}
		</div>
	{/if}
	{#if form?.message}
		<div role="status" class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
			{form.message}
		</div>
	{/if}

	{#if editOpen}
		<form
			method="POST"
			action="?/updateClient"
			use:enhance
			class="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900"
		>
			<div>
				<label for="e-name" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Nama Instansi *</label>
				<input id="e-name" name="name" type="text" required value={data.client.name} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
			</div>
			<div>
				<label for="e-cat" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Kategori</label>
				<select id="e-cat" name="category" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
					{#each KATEGORI_KLIEN as kat}
						<option value={kat} selected={data.client.category === kat}>{kat}</option>
					{/each}
				</select>
			</div>
			<div>
				<label for="e-pic" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Nama PIC</label>
				<input id="e-pic" name="picName" type="text" value={data.client.picName} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
			</div>
			<div>
				<label for="e-wa" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Nomor WA</label>
				<input id="e-wa" name="picWa" type="tel" value={data.client.picWa} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
			</div>
			<div>
				<label for="e-city" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Kota</label>
				<input id="e-city" name="city" type="text" value={data.client.city} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
			</div>
			<div>
				<label for="e-email" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Email</label>
				<input id="e-email" name="email" type="email" value={data.client.email} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
			</div>
			<div class="sm:col-span-2">
				<label for="e-notes" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Catatan Internal</label>
				<textarea id="e-notes" name="notes" rows={2} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">{data.client.notes}</textarea>
			</div>
			<div class="sm:col-span-2 flex justify-end">
				<button type="submit" class="min-h-[42px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600">
					Simpan Perubahan
				</button>
			</div>
		</form>
	{/if}

	<!-- Kartu Langganan per Produk -->
	<section class="space-y-3">
		<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
			Langganan per Produk ({data.subscriptions.length})
		</h2>
		{#if data.subscriptions.length === 0}
			<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
				Instansi ini belum memiliki langganan produk. Klik "+ Terbitkan Lisensi Baru" untuk memulai.
			</div>
		{:else}
			<div class="grid gap-4 md:grid-cols-2">
				{#each data.subscriptions as sub}
					<article class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
						<div class="flex items-start justify-between gap-3">
							<div>
								<p class="font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">{sub.productCode}</p>
								<h3 class="text-base font-bold text-slate-900 dark:text-slate-100">{sub.productName}</h3>
							</div>
							<form method="POST" action="?/updateSubscriptionStatus" use:enhance class="flex items-center gap-1.5">
								<input type="hidden" name="subscriptionId" value={sub.id} />
								<select
									name="status"
									aria-label="Status langganan {sub.productCode}"
									class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
								>
									{#each STATUS_LANGGANAN as st}
										<option value={st} selected={sub.status === st}>{st}</option>
									{/each}
								</select>
								<button type="submit" class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
									Ubah
								</button>
							</form>
						</div>

						{#if sub.activeLicenseCode}
							<div class="mt-3 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950">
								<p class="font-mono font-bold text-slate-900 dark:text-slate-100">
									{sub.activeLicenseCode} ({sub.activeLicenseType === 'beli_putus' ? 'Beli Putus' : 'Sewa'})
								</p>
								<p class="mt-1 text-slate-600 dark:text-slate-400">
									Berlaku: {sub.activeExpiresAt ?? 'Selamanya'} | Update s.d.: {sub.activeUpdatesUntil}
								</p>
							</div>
							<div class="mt-3 flex flex-wrap gap-2">
								{#if sub.activeLicenseText}
									<button
										type="button"
										onclick={() => copyText(sub.id, sub.activeLicenseText ?? '')}
										class="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
									>
										{copiedCode === sub.id ? 'Tersalin!' : 'Salin LIS1'}
									</button>
								{/if}
								{#if sub.activeLicenseUid}
									<a
										href="/api/licenses/{sub.activeLicenseUid}/download"
										class="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 px-3 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
									>
										Unduh .lic
									</a>
									<a
										href="/lisensi/{sub.activeLicenseUid}/perpanjang"
										class="inline-flex min-h-[38px] items-center rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600"
									>
										Perpanjang / Revisi
									</a>
								{/if}
							</div>
						{/if}

						<!-- Telemetri Online & Kontrol Directive LDIR1 -->
						<div class="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<span class="font-semibold text-slate-700 dark:text-slate-300">
									Telemetri &amp; Directive Online
								</span>
								<span class="rounded-md bg-slate-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
									Directive: {sub.directiveAction} (#{sub.directiveSeq})
								</span>
							</div>
							{#if sub.lastHeartbeatAt}
								<p class="mt-1.5 text-slate-600 dark:text-slate-400">
									Terakhir online: {sub.lastHeartbeatAt.slice(0, 16).replace('T', ' ')} UTC
									{#if sub.lastRuntime} | {sub.lastRuntime}{/if}
									{#if sub.lastAppVersion} v{sub.lastAppVersion}{/if}
									{#if sub.lastBuildDate} (build {sub.lastBuildDate}){/if}
									{#if sub.lastHost} | {sub.lastHost}{/if}
								</p>
							{:else}
								<p class="mt-1.5 text-slate-500 dark:text-slate-400">
									Belum ada sinyal heartbeat online dari perangkat klien.
								</p>
							{/if}

							{#if sub.anomalyFlag}
								<div class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
									<p class="min-w-0 flex-1 text-xs">{sub.anomalyReason ?? 'Anomali terdeteksi.'}</p>
									<form method="POST" action="?/dismissAnomaly" use:enhance>
										<input type="hidden" name="subscriptionId" value={sub.id} />
										<button type="submit" class="rounded-md border border-red-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-red-100 dark:border-red-800 dark:hover:bg-red-900/50">
											Tandai Selesai
										</button>
									</form>
								</div>
							{/if}

							{#if sub.activeLicenseUid}
								<details class="mt-2.5">
									<summary class="cursor-pointer font-semibold text-teal-700 hover:underline dark:text-teal-300">
										Ubah Directive Online (LDIR1)
									</summary>
									<form method="POST" action="?/signDirective" use:enhance class="mt-2.5 grid gap-2 sm:grid-cols-2">
										<input type="hidden" name="subscriptionId" value={sub.id} />
										<div>
											<label for="dir-act-{sub.id}" class="block text-[11px] font-medium text-slate-600 dark:text-slate-400">Aksi</label>
											<select id="dir-act-{sub.id}" name="action" class="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900">
												<option value="ok" selected={sub.directiveAction === 'ok'}>Normal (ok)</option>
												<option value="warning" selected={sub.directiveAction === 'warning'}>Peringatan Tagihan (warning)</option>
												<option value="suspended" selected={sub.directiveAction === 'suspended'}>Tangguhkan Baca-Saja (suspended)</option>
												<option value="revoked" selected={sub.directiveAction === 'revoked'}>Cabut Lisensi (revoked)</option>
											</select>
										</div>
										<div>
											<label for="dir-due-{sub.id}" class="block text-[11px] font-medium text-slate-600 dark:text-slate-400">Batas Waktu (opsional)</label>
											<input id="dir-due-{sub.id}" name="dueDate" type="date" class="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900" />
										</div>
										<div class="sm:col-span-2">
											<label for="dir-msg-{sub.id}" class="block text-[11px] font-medium text-slate-600 dark:text-slate-400">Pesan untuk Klien (opsional)</label>
											<input id="dir-msg-{sub.id}" name="message" type="text" maxlength={300} placeholder="Contoh: Tagihan termin 2 menunggu pelunasan." class="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900" />
										</div>
										{#if !data.signingUnlocked}
											<div class="sm:col-span-2">
												<label for="dir-pass-{sub.id}" class="block text-[11px] font-medium text-slate-600 dark:text-slate-400">Passphrase Signing</label>
												<input id="dir-pass-{sub.id}" name="passphrase" type="password" required minlength={12} placeholder="Minimal 12 karakter" class="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900" />
											</div>
										{/if}
										<div class="sm:col-span-2 flex justify-end">
											<button type="submit" class="min-h-[38px] rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500">
												Tandatangani &amp; Aktifkan Directive
											</button>
										</div>
									</form>
								</details>
							{/if}
						</div>
					</article>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Inventaris Perangkat & Domain Website -->
	<div class="grid gap-6 lg:grid-cols-2">
		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
					Inventaris Perangkat & Server ({data.devices.length})
				</h2>
				<button
					type="button"
					onclick={pasteAndDetect}
					class="min-h-[36px] rounded-lg border border-teal-300 bg-teal-50 px-3 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
				>
					Tempel & Deteksi Otomatis
				</button>
			</div>

			{#if pasteInfo}
				<p class="mt-2 text-xs text-teal-700 dark:text-teal-300">{pasteInfo}</p>
			{/if}

			<form method="POST" action="?/addDevice" use:enhance class="mt-3 grid gap-2 sm:grid-cols-5">
				<input
					name="deviceCode"
					type="text"
					required
					bind:value={newDeviceCode}
					placeholder="W/A/S-XXXX-XXXX-XXXX-XXXX"
					aria-label="Kode perangkat baru"
					class="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
				/>
				<input
					name="humanLabel"
					type="text"
					bind:value={newDeviceLabel}
					placeholder="Label (mis. PC TU)"
					aria-label="Label perangkat"
					class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
				/>
				<button type="submit" class="min-h-[38px] rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
					Tambah
				</button>
			</form>

			{#if data.devices.length === 0}
				<p class="mt-4 text-xs text-slate-500 dark:text-slate-400">Belum ada perangkat terdaftar.</p>
			{:else}
				<div class="mt-4 space-y-2.5">
					{#each data.devices as dev}
						<form method="POST" action="?/updateDevice" use:enhance class="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
							<input type="hidden" name="deviceId" value={dev.id} />
							<div class="min-w-0 flex-1">
								<p class="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
									{dev.deviceCode}
								</p>
								<p class="text-[11px] text-slate-500 dark:text-slate-400">{dev.deviceType}</p>
							</div>
							<input
								name="humanLabel"
								type="text"
								value={dev.humanLabel}
								placeholder="Beri label..."
								aria-label="Label untuk {dev.deviceCode}"
								class="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
							/>
							<select
								name="status"
								aria-label="Status {dev.deviceCode}"
								class="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
							>
								<option value="aktif" selected={dev.status === 'aktif'}>aktif</option>
								<option value="diganti" selected={dev.status === 'diganti'}>diganti</option>
								<option value="dicabut" selected={dev.status === 'dicabut'}>dicabut</option>
							</select>
							<button type="submit" class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
								Simpan
							</button>
						</form>
					{/each}
				</div>
			{/if}
		</section>

		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Domain Website ({data.websites.length})
			</h2>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
				Hanya domain FQDN valid (alamat IP dan localhost ditolak sesuai aturan pemeriksa).
			</p>

			<form method="POST" action="?/addWebsite" use:enhance class="mt-3 flex gap-2">
				<input
					name="domain"
					type="text"
					required
					bind:value={newDomain}
					placeholder="absensi.sekolah.sch.id"
					aria-label="Domain website baru"
					class="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
				/>
				<button type="submit" class="min-h-[38px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
					Tambah
				</button>
			</form>

			{#if data.websites.length === 0}
				<p class="mt-4 text-xs text-slate-500 dark:text-slate-400">Belum ada domain terdaftar.</p>
			{:else}
				<div class="mt-4 space-y-2">
					{#each data.websites as web}
						<div class="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-800">
							<span class="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">{web.domain}</span>
							<form method="POST" action="?/toggleWebsite" use:enhance class="flex items-center gap-2">
								<input type="hidden" name="websiteId" value={web.id} />
								<input type="hidden" name="nextStatus" value={web.status === 'aktif' ? 'nonaktif' : 'aktif'} />
								<span class="text-[11px] font-semibold {web.status === 'aktif' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}">
									{web.status}
								</span>
								<button type="submit" class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
									{web.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
								</button>
							</form>
						</div>
					{/each}
				</div>
			{/if}
		</section>
	</div>

	<!-- Riwayat Lisensi Klien -->
	<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
		<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
			Riwayat Lisensi ({data.licenses.length})
		</h2>
		{#if data.licenses.length === 0}
			<p class="mt-3 text-xs text-slate-500 dark:text-slate-400">Belum ada lisensi untuk instansi ini.</p>
		{:else}
			<div class="mt-4 overflow-x-auto">
				<table class="w-full text-left text-xs">
					<thead>
						<tr class="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
							<th class="py-2 pr-3 font-medium">ID Lisensi</th>
							<th class="py-2 pr-3 font-medium">Produk</th>
							<th class="py-2 pr-3 font-medium">Jenis</th>
							<th class="py-2 pr-3 font-medium">Terbit</th>
							<th class="py-2 pr-3 font-medium">Berlaku Sampai</th>
							<th class="py-2 font-medium">Aksi</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
						{#each data.licenses as lic}
							<tr>
								<td class="py-2.5 pr-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
									{lic.licenseCode}
									{#if lic.isLegacyDuplicate}
										<span class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-slate-500 dark:bg-slate-800">
											Arsip Ganda
										</span>
									{/if}
								</td>
								<td class="py-2.5 pr-3 font-mono text-slate-600 dark:text-slate-400">{lic.productCode}</td>
								<td class="py-2.5 pr-3">{lic.licenseType === 'beli_putus' ? 'Beli Putus' : 'Sewa'}</td>
								<td class="py-2.5 pr-3 font-mono">{lic.issuedDate}</td>
								<td class="py-2.5 pr-3 font-mono">{lic.expiresAt ?? 'Selamanya'}</td>
								<td class="py-2.5 flex flex-wrap gap-2">
									<button
										type="button"
										onclick={() => copyText(lic.uid, lic.licenseText)}
										class="rounded border border-slate-200 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
									>
										{copiedCode === lic.uid ? 'Tersalin' : 'Salin'}
									</button>
									<a
										href="/api/licenses/{lic.uid}/download"
										class="rounded border border-slate-200 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
									>
										.lic
									</a>
									{#if !lic.isLegacyDuplicate}
										<a
											href="/lisensi/{lic.uid}/perpanjang"
											class="rounded border border-teal-200 bg-teal-50 px-2 py-1 font-semibold text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
										>
											Perpanjang
										</a>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>

	<!-- Tagihan & Log Follow-Up -->
	<div class="grid gap-6 lg:grid-cols-2">
		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<div class="flex items-center justify-between">
				<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
					Tagihan Klien ({data.invoices.length})
				</h2>
				<a href="/tagihan" class="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
					Kelola Tagihan
				</a>
			</div>
			{#if data.invoices.length === 0}
				<p class="mt-3 text-xs text-slate-500 dark:text-slate-400">Belum ada tagihan untuk instansi ini.</p>
			{:else}
				<div class="mt-3 space-y-2">
					{#each data.invoices as inv}
						<div class="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-800">
							<div>
								<a href="/tagihan/{inv.id}" class="font-mono font-bold text-teal-700 hover:underline dark:text-teal-300">
									{inv.invoiceNumber}
								</a>
								<p class="text-slate-500">Jatuh tempo: {inv.dueDate} | Status: {inv.status}</p>
							</div>
							<div class="flex items-center gap-2">
								<span class="font-mono font-semibold">{formatRupiah(inv.amountIdr)}</span>
								<a href="/api/invoices/{inv.id}/pdf" class="rounded border border-slate-200 px-2 py-1 dark:border-slate-700">PDF</a>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</section>

		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Riwayat & Catat Follow-Up ({data.followUps.length})
			</h2>
			<form method="POST" action="?/logFollowUp" use:enhance class="mt-3 space-y-2.5">
				<textarea name="message" rows={2} required placeholder="Catatan hasil chat WA / telepon..." class="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"></textarea>
				<div class="grid gap-2 sm:grid-cols-3">
					<input name="promisedPayDate" type="date" aria-label="Janji bayar" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
					<input name="nextFollowUpAt" type="date" aria-label="Follow-up berikutnya" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
					<button type="submit" class="min-h-[36px] rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
						Simpan Log
					</button>
				</div>
			</form>
			{#if data.followUps.length > 0}
				<div class="mt-3 space-y-2">
					{#each data.followUps as f}
						<div class="rounded-xl border border-slate-200 p-2.5 text-xs dark:border-slate-800">
							<p class="font-mono text-[11px] text-slate-500">
								{f.createdAt.slice(0, 10)}
								{#if f.promisedPayDate} | Janji bayar: {f.promisedPayDate}{/if}
								{#if f.nextFollowUpAt} | Jadwal: {f.nextFollowUpAt}{/if}
							</p>
							<p class="mt-1 text-slate-800 dark:text-slate-200">{f.message}</p>
						</div>
					{/each}
				</div>
			{/if}
		</section>
	</div>
</div>
