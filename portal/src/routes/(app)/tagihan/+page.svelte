<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { formatRupiah } from '$lib/utils/detect';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let modalOpen = $state(false);
	let selectedClientId = $state(untrack(() => data.clients[0]?.id ?? ''));
	let creating = $state(false);

	const clientSubs = $derived(
		data.subscriptions.filter((s) => s.clientId === selectedClientId)
	);

	function statusBadge(status: string, isOverdue: boolean): string {
		if (status === 'lunas') return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
		if (isOverdue) return 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300';
		if (status === 'sebagian') return 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
		if (status === 'batal') return 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
		return 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300';
	}
</script>

<svelte:head>
	<title>Tagihan & Invoice | Portal Lisensi KOS</title>
</svelte:head>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && modalOpen) modalOpen = false;
	}}
/>

<div class="space-y-6">
	<div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-slate-100">
				Tagihan & Pembayaran
			</h1>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Kelola invoice, catat DP atau pelunasan, cetak PDF, dan kirim pengingat WhatsApp.
			</p>
		</div>
		<button
			type="button"
			onclick={() => (modalOpen = true)}
			class="min-h-[44px] rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600"
		>
			+ Buat Tagihan Baru
		</button>
	</div>

	{#if form?.error}
		<div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
			{form.error}
		</div>
	{/if}

	<section class="grid gap-4 sm:grid-cols-2">
		<div class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Total Piutang / Belum Lunas</p>
			<p class="mt-2 text-2xl font-bold text-red-700 dark:text-red-300">{formatRupiah(data.summary.unpaidTotal)}</p>
			<p class="mt-1 text-xs text-slate-500">{data.summary.unpaidCount} invoice aktif menunggu pembayaran</p>
		</div>
		<div class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400">Total Pembayaran Lunas</p>
			<p class="mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-300">{formatRupiah(data.summary.paidTotal)}</p>
			<p class="mt-1 text-xs text-slate-500">Akumulasi tagihan berstatus lunas</p>
		</div>
	</section>

	<form method="GET" class="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
		<input
			type="search"
			name="q"
			value={data.filters.q}
			placeholder="Cari nomor invoice atau instansi..."
			aria-label="Cari tagihan"
			class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
		/>
		<select name="status" aria-label="Filter status tagihan" class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
			<option value="">Semua Status</option>
			<option value="belum_bayar" selected={data.filters.status === 'belum_bayar'}>Belum Bayar</option>
			<option value="sebagian" selected={data.filters.status === 'sebagian'}>DP / Sebagian</option>
			<option value="lunas" selected={data.filters.status === 'lunas'}>Lunas</option>
			<option value="batal" selected={data.filters.status === 'batal'}>Batal</option>
		</select>
		<button type="submit" class="min-h-[40px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
			Filter
		</button>
	</form>

	{#if data.invoices.length === 0}
		<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
			Belum ada tagihan yang tercatat. Klik "+ Buat Tagihan Baru" untuk membuat invoice pertama.
		</div>
	{:else}
		<div class="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
			<table class="w-full text-left text-xs">
				<thead>
					<tr class="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
						<th class="py-2.5 pr-3 font-medium">No. Invoice</th>
						<th class="py-2.5 pr-3 font-medium">Instansi</th>
						<th class="py-2.5 pr-3 font-medium">Jatuh Tempo</th>
						<th class="py-2.5 pr-3 font-medium">Total</th>
						<th class="py-2.5 pr-3 font-medium">Sisa</th>
						<th class="py-2.5 pr-3 font-medium">Status</th>
						<th class="py-2.5 font-medium">Aksi</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
					{#each data.invoices as inv}
						<tr>
							<td class="py-2.5 pr-3 font-mono font-bold text-slate-900 dark:text-slate-100">
								<a href="/tagihan/{inv.id}" class="text-teal-700 hover:underline dark:text-teal-300">
									{inv.invoiceNumber}
								</a>
							</td>
							<td class="py-2.5 pr-3 font-medium">
								<a href="/klien/{inv.clientId}" class="hover:underline">{inv.clientName}</a>
							</td>
							<td class="py-2.5 pr-3 font-mono">{inv.dueDate}</td>
							<td class="py-2.5 pr-3 font-mono">{formatRupiah(inv.amountIdr)}</td>
							<td class="py-2.5 pr-3 font-mono font-semibold">{formatRupiah(inv.remainingIdr)}</td>
							<td class="py-2.5 pr-3">
								<span class="rounded-md px-2 py-0.5 font-semibold {statusBadge(inv.status, inv.isOverdue)}">
									{inv.isOverdue ? 'lewat' : inv.status}
								</span>
							</td>
							<td class="py-2.5 flex flex-wrap gap-1.5">
								<a href="/tagihan/{inv.id}" class="rounded border border-slate-200 px-2.5 py-1 font-semibold hover:bg-slate-100 dark:border-slate-700">
									Detail
								</a>
								<a href="/api/invoices/{inv.id}/pdf" class="rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-100 dark:border-slate-700">
									PDF
								</a>
								{#if inv.waLink}
									<a href={inv.waLink} target="_blank" rel="noopener noreferrer" class="rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white">
										WA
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

{#if modalOpen}
	<div class="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="add-inv-title">
		<div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
			<div class="flex items-center justify-between">
				<h2 id="add-inv-title" class="text-lg font-bold text-slate-900 dark:text-slate-100">Buat Tagihan Baru</h2>
				<button type="button" onclick={() => (modalOpen = false)} class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700">Tutup</button>
			</div>

			<form
				method="POST"
				action="?/createInvoice"
				use:enhance={() => {
					creating = true;
					return async ({ update }) => {
						creating = false;
						await update();
					};
				}}
				class="mt-4 space-y-3.5"
			>
				<div>
					<label for="i-client" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Instansi *</label>
					<select id="i-client" name="clientId" bind:value={selectedClientId} required class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
						{#each data.clients as c}
							<option value={c.id}>{c.name}</option>
						{/each}
					</select>
				</div>

				{#if clientSubs.length > 0}
					<div>
						<label for="i-sub" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Produk Terkait (opsional)</label>
						<select id="i-sub" name="subscriptionId" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
							<option value="">Umum / Tanpa produk spesifik</option>
							{#each clientSubs as s}
								<option value={s.id}>{s.productCode} - {s.productName}</option>
							{/each}
						</select>
					</div>
				{/if}

				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<label for="i-amt" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Nominal (Rp) *</label>
						<input id="i-amt" name="amountIdr" type="number" min={1000} step={1000} required placeholder="1500000" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
					<div>
						<label for="i-due" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Jatuh Tempo *</label>
						<input id="i-due" name="dueDate" type="date" required value={data.defaultDueDate} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
				</div>

				<div>
					<label for="i-notes" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Catatan / Rincian</label>
					<textarea id="i-notes" name="notes" rows={2} placeholder="Perpanjangan lisensi tahunan..." class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"></textarea>
				</div>

				<div class="flex justify-end gap-2 pt-2">
					<button type="button" onclick={() => (modalOpen = false)} class="min-h-[42px] rounded-xl border border-slate-200 px-4 text-sm dark:border-slate-700">Batal</button>
					<button type="submit" disabled={creating} class="min-h-[42px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white disabled:opacity-60 dark:bg-teal-600">
						{creating ? 'Menyimpan...' : 'Buat Tagihan'}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
