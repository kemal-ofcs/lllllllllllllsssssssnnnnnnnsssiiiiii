<script lang="ts">
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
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
				Kendali klien, perangkat berlabel, penerbitan cepat, perpanjangan, dan bulk generate.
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
				href="/bulk"
				class="inline-flex min-h-[42px] items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
			>
				Bulk Generate
			</a>
			<div class="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-800 dark:bg-slate-900">
				<span class="text-slate-500 dark:text-slate-400">Berikutnya: </span>
				<span class="font-mono font-semibold text-teal-700 dark:text-teal-300">
					{data.nextLicenseCode}
				</span>
			</div>
		</div>
	</div>

	<!-- Ringkasan Nyata DB -->
	<section aria-label="Statistik utama" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<div class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Produk & Vault Kunci</p>
			<p class="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
				{data.stats.productsWithKey} / {data.stats.productsTotal}
			</p>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Kunci privat terenkripsi di vault</p>
		</div>

		<div class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Total Instansi / Klien</p>
			<p class="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
				{data.stats.clientsTotal}
			</p>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Entitas pemegang lisensi unik</p>
		</div>

		<div class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Langganan Aktif</p>
			<p class="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
				{data.stats.subscriptionsActive} / {data.stats.subscriptionsTotal}
			</p>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Per pasangan klien dan produk</p>
		</div>

		<div class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Total Lisensi Tercatat</p>
			<p class="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
				{data.stats.licensesTotal}
			</p>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Terverifikasi Ed25519 di database</p>
		</div>
	</section>

	<!-- Status Produk -->
	<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Produk Terdaftar
			</h2>
			<a
				href="/produk"
				class="text-sm font-medium text-teal-700 hover:underline dark:text-teal-400"
			>
				Kelola Produk & Kunci
			</a>
		</div>

		{#if data.products.length === 0}
			<div class="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
				<p class="text-sm font-medium text-slate-700 dark:text-slate-300">
					Belum ada produk di database.
				</p>
				<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
					Jalankan skrip migrasi data lama atau buat produk baru di menu Produk & Kunci.
				</p>
			</div>
		{:else}
			<div class="mt-4 grid gap-3 sm:grid-cols-3">
				{#each data.products as prod}
					<div class="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
						<div class="flex items-start justify-between gap-2">
							<div>
								<p class="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
									{prod.code}
								</p>
								<p class="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
									{prod.name}
								</p>
							</div>
							<span
								class="rounded-md px-2 py-0.5 text-[11px] font-semibold {prod.hasKey
									? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
									: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'}"
							>
								{prod.hasKey ? 'Vault Siap' : 'Belum Ada Kunci'}
							</span>
						</div>
						<p class="mt-3 text-xs text-slate-600 dark:text-slate-400">
							{prod.subCount} langganan, {prod.licCount} lisensi
						</p>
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
				<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
					Jalankan <code class="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">bun run migrate:legacy</code> untuk mengimpor data dari register.csv.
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
										<span class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-slate-600 dark:bg-slate-800 dark:text-slate-400">
											Arsip Ganda
										</span>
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
