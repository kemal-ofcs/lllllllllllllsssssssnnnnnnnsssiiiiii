<script lang="ts">
	import { untrack } from 'svelte';
	import type { BulkRowInput, BulkRowValidation } from '$lib/server/license/bulk';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const defaultProduct = untrack(
		() => data.products.find((p) => p.hasKey)?.code || data.products[0]?.code || 'kos-absensi'
	);

	let inputMode = $state<'table' | 'csv'>('table');
	let rows = $state<BulkRowInput[]>([
		{
			nama_instansi: '',
			pic: '',
			no_wa: '',
			produk: defaultProduct,
			jenis: 'sewa',
			hari: 365,
			kode_perangkat: '',
			instance_web: '',
			website: '',
			kunci_mobile: false
		}
	]);
	let csvText = $state('');
	let passphrase = $state('');
	let previewResult = $state<{
		allValid: boolean;
		validCount: number;
		invalidCount: number;
		results: BulkRowValidation[];
	} | null>(null);
	let generateResult = $state<{
		count: number;
		zipFileName: string;
		zipBase64: string;
		items: Array<{
			uid: string;
			licenseCode: string;
			productCode: string;
			clientId: string;
			holderName: string;
			fileName: string;
			waLink: string | null;
			expiresAt: string | null;
		}>;
	} | null>(null);
	let errorMsg = $state('');
	let busy = $state(false);

	function addRow() {
		rows = [
			...rows,
			{
				nama_instansi: '',
				pic: '',
				no_wa: '',
				produk: defaultProduct,
				jenis: 'sewa',
				hari: 365,
				kode_perangkat: '',
				instance_web: '',
				website: '',
				kunci_mobile: false
			}
		];
		previewResult = null;
	}

	function removeRow(index: number) {
		if (rows.length <= 1) return;
		rows = rows.filter((_, i) => i !== index);
		previewResult = null;
	}

	function downloadTemplateCsv() {
		const blob = new Blob([data.csvTemplate], { type: 'text/csv;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'template-bulk-lisensi.csv';
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
	}

	async function handleCsvFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		csvText = await file.text();
		previewResult = null;
	}

	async function runPreview() {
		errorMsg = '';
		generateResult = null;
		busy = true;
		try {
			const payload = inputMode === 'csv' ? { csvText } : { rows };
			const res = await fetch('/api/bulk/preview', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});
			const body = await res.json();
			if (!res.ok || !body.ok) {
				errorMsg = body.error || 'Gagal memvalidasi baris.';
				previewResult = null;
				return;
			}
			previewResult = body;
		} catch {
			errorMsg = 'Gangguan jaringan saat memvalidasi.';
		} finally {
			busy = false;
		}
	}

	function downloadZipFromBase64(base64: string, fileName: string) {
		const bin = atob(base64);
		const bytes = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
		const blob = new Blob([bytes], { type: 'application/zip' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = fileName;
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
	}

	async function runGenerate() {
		errorMsg = '';
		busy = true;
		try {
			const payload =
				inputMode === 'csv'
					? { csvText, passphrase: passphrase || undefined }
					: { rows, passphrase: passphrase || undefined };
			const res = await fetch('/api/bulk/generate', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});
			const body = await res.json();
			if (!res.ok || !body.ok) {
				errorMsg = body.error || 'Gagal menerbitkan lisensi massal.';
				return;
			}
			generateResult = body;
			downloadZipFromBase64(body.zipBase64, body.zipFileName);
		} catch {
			errorMsg = 'Gangguan jaringan saat menerbitkan massal.';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Bulk Generate | Portal Lisensi KOS</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-wrap items-end justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-slate-100">
				Penerbitan Massal (Bulk Generate)
			</h1>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Terbitkan puluhan lisensi sekaligus dari tabel atau CSV, validasi semua baris, lalu unduh 1 arsip ZIP berisi berkas .lic dan rekap-pengiriman.csv.
			</p>
		</div>
		<button
			type="button"
			onclick={downloadTemplateCsv}
			class="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
		>
			Unduh Template CSV
		</button>
	</div>

	{#if errorMsg}
		<div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
			{errorMsg}
		</div>
	{/if}

	<div class="flex gap-2">
		<button
			type="button"
			onclick={() => {
				inputMode = 'table';
				previewResult = null;
			}}
			class="min-h-[40px] rounded-xl px-4 text-xs font-semibold {inputMode === 'table'
				? 'bg-teal-700 text-white dark:bg-teal-600'
				: 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'}"
		>
			Tabel Multi-Baris
		</button>
		<button
			type="button"
			onclick={() => {
				inputMode = 'csv';
				previewResult = null;
			}}
			class="min-h-[40px] rounded-xl px-4 text-xs font-semibold {inputMode === 'csv'
				? 'bg-teal-700 text-white dark:bg-teal-600'
				: 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'}"
		>
			Impor CSV
		</button>
	</div>

	<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
		{#if inputMode === 'table'}
			<div class="overflow-x-auto">
				<table class="w-full text-left text-xs">
					<thead>
						<tr class="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
							<th class="py-2 pr-2">#</th>
							<th class="py-2 pr-2">Nama Instansi *</th>
							<th class="py-2 pr-2">PIC</th>
							<th class="py-2 pr-2">No. WA</th>
							<th class="py-2 pr-2">Produk</th>
							<th class="py-2 pr-2">Jenis</th>
							<th class="py-2 pr-2">Hari</th>
							<th class="py-2 pr-2">Perangkat (pisah spasi)</th>
							<th class="py-2 pr-2">Instance Web</th>
							<th class="py-2 pr-2">Website</th>
							<th class="py-2">Aksi</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-100 dark:divide-slate-800">
						{#each rows as row, idx}
							<tr>
								<td class="py-2 pr-2 font-mono">{idx + 1}</td>
								<td class="py-2 pr-2">
									<input type="text" bind:value={row.nama_instansi} placeholder="SMK Contoh" class="w-40 rounded border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950" />
								</td>
								<td class="py-2 pr-2">
									<input type="text" bind:value={row.pic} placeholder="PIC" class="w-28 rounded border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950" />
								</td>
								<td class="py-2 pr-2">
									<input type="text" bind:value={row.no_wa} placeholder="0812..." class="w-28 rounded border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950" />
								</td>
								<td class="py-2 pr-2">
									<select bind:value={row.produk} class="rounded border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950">
										{#each data.products as p}
											<option value={p.code}>{p.code}</option>
										{/each}
									</select>
								</td>
								<td class="py-2 pr-2">
									<select bind:value={row.jenis} class="rounded border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950">
										<option value="sewa">sewa</option>
										<option value="beli_putus">beli_putus</option>
									</select>
								</td>
								<td class="py-2 pr-2">
									<input type="number" min={1} max={3650} bind:value={row.hari} class="w-16 rounded border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950" />
								</td>
								<td class="py-2 pr-2">
									<input type="text" bind:value={row.kode_perangkat} placeholder="W-..." class="w-36 rounded border border-slate-300 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950" />
								</td>
								<td class="py-2 pr-2">
									<input type="text" bind:value={row.instance_web} placeholder="S-..." class="w-36 rounded border border-slate-300 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950" />
								</td>
								<td class="py-2 pr-2">
									<input type="text" bind:value={row.website} placeholder="domain.sch.id" class="w-36 rounded border border-slate-300 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950" />
								</td>
								<td class="py-2">
									<button type="button" onclick={() => removeRow(idx)} disabled={rows.length <= 1} class="rounded border border-red-200 px-2 py-1 text-red-700 disabled:opacity-40 dark:border-red-900 dark:text-red-300">
										Hapus
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<button
				type="button"
				onclick={addRow}
				class="mt-3 min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
			>
				+ Tambah Baris
			</button>
		{:else}
			<div class="space-y-3">
				<div>
					<label for="csv-file" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Unggah Berkas CSV</label>
					<input id="csv-file" type="file" accept=".csv,.txt" onchange={handleCsvFile} class="mt-1 block text-xs" />
				</div>
				<div>
					<label for="csv-raw" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Atau Tempel Isi CSV</label>
					<textarea id="csv-raw" rows={7} bind:value={csvText} placeholder={data.csvTemplate} class="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"></textarea>
				</div>
			</div>
		{/if}

		<div class="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
			{#if !data.signingUnlocked}
				<div class="w-full max-w-xs">
					<label for="b-pass" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Passphrase Signing</label>
					<input id="b-pass" type="password" bind:value={passphrase} placeholder="Minimal 12 karakter" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
				</div>
			{:else}
				<p class="text-xs font-medium text-emerald-700 dark:text-emerald-300">
					Sesi signing aktif (siap terbitkan massal).
				</p>
			{/if}

			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					disabled={busy}
					onclick={runPreview}
					class="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
				>
					{busy ? 'Memeriksa...' : '1. Pratinjau & Validasi'}
				</button>
				<button
					type="button"
					disabled={busy || !previewResult?.allValid}
					onclick={runGenerate}
					class="min-h-[44px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600"
				>
					{busy ? 'Menerbitkan...' : '2. Terbitkan & Unduh ZIP'}
				</button>
			</div>
		</div>
	</section>

	{#if previewResult}
		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-sm font-bold text-slate-900 dark:text-slate-100">
				Hasil Validasi: {previewResult.validCount} Sah, {previewResult.invalidCount} Bermasalah
			</h2>
			<div class="mt-3 space-y-2 text-xs">
				{#each previewResult.results as r}
					<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 {r.valid ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/30' : 'border-red-200 bg-red-50/60 dark:border-red-900 dark:bg-red-950/30'}">
						<div>
							<span class="font-mono font-bold">#{r.rowIndex}</span>
							<span class="ml-2 font-semibold">{r.input.nama_instansi || '(tanpa nama)'}</span>
							<span class="ml-2 font-mono text-slate-500">{r.input.produk} ({r.input.jenis})</span>
						</div>
						<div class={r.valid ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}>
							{r.valid ? 'Siap terbit' : r.errors.join(' ')}
						</div>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	{#if generateResult}
		<section role="status" class="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 dark:border-emerald-800 dark:bg-emerald-950/60">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h2 class="text-base font-bold text-emerald-950 dark:text-emerald-100">
						{generateResult.count} Lisensi Berhasil Diterbitkan
					</h2>
					<p class="text-xs text-emerald-800 dark:text-emerald-200">
						Arsip {generateResult.zipFileName} berisi semua file .lic dan rekap-pengiriman.csv.
					</p>
				</div>
				<button
					type="button"
					onclick={() => generateResult && downloadZipFromBase64(generateResult.zipBase64, generateResult.zipFileName)}
					class="min-h-[42px] rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white"
				>
					Unduh Ulang {generateResult.zipFileName}
				</button>
			</div>

			<div class="mt-4 space-y-2 text-xs">
				{#each generateResult.items as item}
					<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2 dark:bg-slate-900">
						<div>
							<span class="font-mono font-bold text-teal-700 dark:text-teal-300">{item.licenseCode}</span>
							<span class="ml-2 font-semibold">{item.holderName}</span>
						</div>
						<div class="flex gap-2">
							{#if item.waLink}
								<a href={item.waLink} target="_blank" rel="noopener noreferrer" class="rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white">
									Kirim WA
								</a>
							{/if}
							<a href="/klien/{item.clientId}" class="rounded border border-slate-300 px-2.5 py-1 dark:border-slate-700">
								Profil
							</a>
						</div>
					</div>
				{/each}
			</div>
		</section>
	{/if}
</div>
