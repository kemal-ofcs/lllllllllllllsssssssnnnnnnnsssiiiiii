<script lang="ts">
	import { formatRupiah } from '$lib/utils/detect';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	function bucketClass(bucket: string): string {
		if (bucket === 'lewat' || bucket === 'h1') {
			return 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300';
		}
		if (bucket === 'h3' || bucket === 'h7') {
			return 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
		}
		return 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300';
	}
</script>

<svelte:head>
	<title>Beranda | Portal Lisensi KOS</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-slate-100">
				Ringkasan Portal Lisensi
			</h1>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Antrean penagihan hari ini, status langganan, vault kunci, dan penerbitan lisensi.
			</p>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			<a
				href="/terbit"
				class="inline-flex min-h-[42px] items-center rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
			>
				+ Terbit Cepat
			</a>
			<a
				href="/tagihan"
				class="inline-flex min-h-[42px] items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
			>
				Tagihan
			</a>
			<div class="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-800 dark:bg-slate-900">
				<span class="text-slate-500 dark:text-slate-400">Berikutnya: </span>
				<span class="font-mono font-semibold text-teal-700 dark:text-teal-300">
					{data.nextLicenseCode}
				</span>
			</div>
		</div>
	</div>

	<!-- KPI Real-Time -->
	<section aria-label="Statistik utama" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<div class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Langganan Aktif</p>
			<p class="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
				{data.stats.subscriptionsActive} / {data.stats.subscriptionsTotal}
			</p>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{data.stats.clientsTotal} instansi terdaftar</p>
		</div>

		<div class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Akan Habis &le; 14 Hari</p>
			<p class="mt-2 text-2xl font-bold text-amber-700 dark:text-amber-300">
				{data.stats.expiringSoon}
			</p>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Langganan sewa perlu perpanjangan</p>
		</div>

		<div class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Tagihan Belum Lunas</p>
			<p class="mt-2 text-xl font-bold text-red-700 dark:text-red-300">
				{formatRupiah(data.stats.unpaidTotalIdr)}
			</p>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{data.stats.unpaidCount} invoice menunggu pelunasan</p>
		</div>

		<div class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Vault Kunci &amp; Lisensi</p>
			<p class="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
				{data.stats.productsWithKey}/{data.stats.productsTotal} · {data.stats.licensesTotal}
			</p>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
				Online 7h: {data.stats.onlineLast7Days} | &gt;30h senyap: {data.stats.staleOver30Days}
			</p>
		</div>
	</section>

	{#if data.anomalies.length > 0}
		<section
			aria-label="Peringatan anomali lisensi"
			class="rounded-2xl border border-red-200 bg-red-50/70 p-5 dark:border-red-900/60 dark:bg-red-950/30"
		>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="text-base font-semibold text-red-900 dark:text-red-200">
					Peringatan Anomali ({data.anomalies.length})
				</h2>
			</div>
			<div class="mt-3 space-y-2">
				{#each data.anomalies as anom}
					<div class="flex flex-col justify-between gap-2 rounded-xl border border-red-200 bg-white p-3 sm:flex-row sm:items-center dark:border-red-900/50 dark:bg-slate-900">
						<div>
							<p class="text-sm font-bold text-slate-900 dark:text-slate-100">
								{anom.clientName}
								<span class="ml-1 font-mono text-xs font-normal text-slate-500">({anom.productCode})</span>
							</p>
							<p class="mt-0.5 text-xs text-red-700 dark:text-red-300">{anom.reason}</p>
						</div>
						<a
							href="/klien/{anom.clientId}"
							class="inline-flex min-h-[38px] items-center rounded-lg border border-red-300 px-3 text-xs font-semibold text-red-800 hover:bg-red-50 dark:border-red-800 dark:text-red-200 dark:hover:bg-red-950/60"
						>
							Tinjau Klien
						</a>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<!-- Antrean Perlu Ditindaklanjuti Hari Ini -->
	<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Perlu Ditindaklanjuti Hari Ini ({data.followUpQueue.length})
			</h2>
			<a href="/tagihan" class="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
				Lihat Semua Tagihan
			</a>
		</div>

		{#if data.followUpQueue.length === 0}
			<div class="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
				<p class="text-sm font-medium text-slate-700 dark:text-slate-300">
					Tidak ada tagihan jatuh tempo, sewa hampir habis, atau jadwal follow-up hari ini.
				</p>
			</div>
		{:else}
			<div class="mt-4 space-y-2.5">
				{#each data.followUpQueue as item}
					<div class="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-3.5 sm:flex-row sm:items-center dark:border-slate-800">
						<div class="min-w-0">
							<div class="flex flex-wrap items-center gap-2">
								<span class="rounded-md px-2 py-0.5 text-[11px] font-bold {bucketClass(item.bucket)}">
									{item.bucketLabel}
								</span>
								<a href="/klien/{item.clientId}" class="text-sm font-bold text-slate-900 hover:underline dark:text-slate-100">
									{item.clientName}
								</a>
								<span class="font-mono text-xs text-slate-500">{item.dueDate}</span>
							</div>
							<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">{item.summary}</p>
						</div>

						<div class="flex flex-wrap gap-2">
							{#if item.waLink}
								<a
									href={item.waLink}
									target="_blank"
									rel="noopener noreferrer"
									class="inline-flex min-h-[38px] items-center rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800"
								>
									WA Penagihan
								</a>
							{/if}
							{#if item.invoiceId}
								<a
									href="/tagihan/{item.invoiceId}"
									class="inline-flex min-h-[38px] items-center rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
								>
									Catat Bayar
								</a>
							{/if}
							{#if item.licenseUid}
								<a
									href="/lisensi/{item.licenseUid}/perpanjang"
									class="inline-flex min-h-[38px] items-center rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
								>
									Perpanjang
								</a>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Daftar 10 Lisensi Terbaru -->
	<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
		<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
			10 Lisensi Terbaru
		</h2>

		{#if data.recentLicenses.length === 0}
			<div class="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
				<p class="text-sm font-medium text-slate-700 dark:text-slate-300">
					Belum ada riwayat lisensi tercatat.
				</p>
			</div>
		{:else}
			<div class="mt-4 overflow-x-auto">
				<table class="w-full text-left text-sm">
					<thead>
						<tr class="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
							<th class="py-2.5 pr-4 font-medium">ID Lisensi</th>
							<th class="py-2.5 pr-4 font-medium">Pemegang</th>
							<th class="py-2.5 pr-4 font-medium">Produk</th>
							<th class="py-2.5 pr-4 font-medium">Jenis</th>
							<th class="py-2.5 pr-4 font-medium">Terbit</th>
							<th class="py-2.5 font-medium">Berlaku Sampai</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
						{#each data.recentLicenses as lic}
							<tr>
								<td class="py-2.5 pr-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
									{#if !lic.isLegacyDuplicate}
										<a
											href="/lisensi/{lic.uid}/perpanjang"
											class="text-teal-700 hover:underline dark:text-teal-300"
										>
											{lic.licenseCode}
										</a>
									{:else}
										{lic.licenseCode}
									{/if}
								</td>
								<td class="py-2.5 pr-4 text-slate-800 dark:text-slate-200">
									<a href="/klien/{lic.clientId}" class="hover:underline">
										{lic.holderName}
									</a>
								</td>
								<td class="py-2.5 pr-4 font-mono text-xs text-slate-600 dark:text-slate-400">
									{lic.productCode}
								</td>
								<td class="py-2.5 pr-4 text-xs text-slate-700 dark:text-slate-300">
									{lic.licenseType === 'beli_putus' ? 'Beli Putus' : 'Sewa'}
								</td>
								<td class="py-2.5 pr-4 font-mono text-xs text-slate-600 dark:text-slate-400">
									{lic.issuedDate}
								</td>
								<td class="py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400">
									{lic.expiresAt ?? 'Selamanya'}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>
