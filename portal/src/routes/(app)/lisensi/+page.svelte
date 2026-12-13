<script lang="ts">
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let copiedUid = $state<string | null>(null);

	async function copyLis(uid: string, text: string) {
		await navigator.clipboard.writeText(text);
		copiedUid = uid;
		setTimeout(() => {
			if (copiedUid === uid) copiedUid = null;
		}, 2000);
	}
</script>

<svelte:head>
	<title>Direktori Lisensi | Portal Lisensi KOS</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-slate-100">
				Direktori Lisensi
			</h1>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Riwayat seluruh lisensi terbit beserta aksi salin teks, unduh .lic, dan perpanjangan.
			</p>
		</div>
		<div class="flex gap-2">
			<a
				href="/bulk"
				class="inline-flex min-h-[42px] items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
			>
				Bulk Generate
			</a>
			<a
				href="/terbit"
				class="inline-flex min-h-[42px] items-center rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600"
			>
				+ Terbit Cepat
			</a>
		</div>
	</div>

	<form
		method="GET"
		class="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
	>
		<input
			type="search"
			name="q"
			value={data.filters.q}
			placeholder="Cari ID lisensi, pemegang, instance..."
			aria-label="Cari lisensi"
			class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
		/>
		<select name="product" aria-label="Filter produk" class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
			<option value="">Semua Produk</option>
			{#each data.products as p}
				<option value={p} selected={data.filters.product === p}>{p}</option>
			{/each}
		</select>
		<div class="flex gap-2">
			<select name="jenis" aria-label="Filter jenis" class="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
				<option value="">Semua Jenis</option>
				<option value="sewa" selected={data.filters.jenis === 'sewa'}>Sewa</option>
				<option value="beli_putus" selected={data.filters.jenis === 'beli_putus'}>Beli Putus</option>
			</select>
			<button type="submit" class="min-h-[40px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
				Cari
			</button>
		</div>
	</form>

	{#if data.licenses.length === 0}
		<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
			Tidak ada lisensi yang cocok dengan filter pencarian.
		</div>
	{:else}
		<div class="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
			<table class="w-full text-left text-xs">
				<thead>
					<tr class="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
						<th class="py-2.5 pr-4 font-medium">ID Lisensi</th>
						<th class="py-2.5 pr-4 font-medium">Pemegang</th>
						<th class="py-2.5 pr-4 font-medium">Produk</th>
						<th class="py-2.5 pr-4 font-medium">Jenis</th>
						<th class="py-2.5 pr-4 font-medium">Terbit</th>
						<th class="py-2.5 pr-4 font-medium">Berlaku</th>
						<th class="py-2.5 font-medium">Aksi</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
					{#each data.licenses as lic}
						<tr>
							<td class="py-2.5 pr-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
								{lic.licenseCode}
								{#if lic.isLegacyDuplicate}
									<span class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-slate-500 dark:bg-slate-800">
										Arsip Ganda
									</span>
								{/if}
							</td>
							<td class="py-2.5 pr-4">
								<a href="/klien/{lic.clientId}" class="font-medium text-slate-900 hover:underline dark:text-slate-100">
									{lic.holderName}
								</a>
							</td>
							<td class="py-2.5 pr-4 font-mono text-slate-600 dark:text-slate-400">{lic.productCode}</td>
							<td class="py-2.5 pr-4">{lic.licenseType === 'beli_putus' ? 'Beli Putus' : 'Sewa'}</td>
							<td class="py-2.5 pr-4 font-mono">{lic.issuedDate}</td>
							<td class="py-2.5 pr-4 font-mono">{lic.expiresAt ?? 'Selamanya'}</td>
							<td class="py-2.5 flex flex-wrap gap-1.5">
								<button
									type="button"
									onclick={() => copyLis(lic.uid, lic.licenseText)}
									class="rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
								>
									{copiedUid === lic.uid ? 'Tersalin' : 'Salin'}
								</button>
								<a
									href="/api/licenses/{lic.uid}/download"
									class="rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
								>
									.lic
								</a>
								{#if !lic.isLegacyDuplicate}
									<a
										href="/lisensi/{lic.uid}/perpanjang"
										class="rounded border border-teal-200 bg-teal-50 px-2.5 py-1 font-semibold text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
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
</div>
