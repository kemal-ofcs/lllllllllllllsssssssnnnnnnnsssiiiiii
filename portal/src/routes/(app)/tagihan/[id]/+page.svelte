<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { formatRupiah } from '$lib/utils/detect';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let selectedTemplateKey = $state(untrack(() => data.waOptions[0]?.key ?? 'pengingat_jatuh_tempo'));
	const selectedWa = $derived(
		data.waOptions.find((o) => o.key === selectedTemplateKey) ?? data.waOptions[0]
	);
	let fuMessage = $state(untrack(() => data.waOptions[0]?.message ?? ''));

	function onTemplateChange(key: string) {
		selectedTemplateKey = key;
		const found = data.waOptions.find((o) => o.key === key);
		if (found) fuMessage = found.message;
	}
</script>

<svelte:head>
	<title>{data.invoice.invoiceNumber} | Portal Lisensi KOS</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
		<div>
			<a href="/tagihan" class="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
				Kembali ke Daftar Tagihan
			</a>
			<h1 class="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
				{data.invoice.invoiceNumber}
			</h1>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				<a href="/klien/{data.invoice.clientId}" class="font-semibold hover:underline">
					{data.invoice.clientName}
				</a>
				| {data.invoice.productName} | Jatuh tempo: {data.invoice.dueDate}
			</p>
		</div>

		<div class="flex flex-wrap gap-2">
			<a
				href="/api/invoices/{data.invoice.id}/pdf"
				class="inline-flex min-h-[42px] items-center rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600"
			>
				Unduh {data.invoice.status === 'lunas' ? 'Kuitansi PDF' : 'Invoice PDF'}
			</a>
			{#if data.invoice.status !== 'batal' && data.invoice.status !== 'lunas'}
				<form method="POST" action="?/cancelInvoice" use:enhance>
					<button type="submit" class="min-h-[42px] rounded-xl border border-red-300 px-3.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300">
						Batalkan Tagihan
					</button>
				</form>
			{/if}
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

	<!-- Ringkasan Nominal -->
	<section class="grid gap-4 sm:grid-cols-4">
		<div class="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs text-slate-500">Total Tagihan</p>
			<p class="mt-1 font-mono text-lg font-bold">{formatRupiah(data.invoice.amountIdr)}</p>
		</div>
		<div class="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs text-slate-500">Sudah Dibayar</p>
			<p class="mt-1 font-mono text-lg font-bold text-emerald-700 dark:text-emerald-300">{formatRupiah(data.invoice.paidIdr)}</p>
		</div>
		<div class="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs text-slate-500">Sisa Tagihan</p>
			<p class="mt-1 font-mono text-lg font-bold text-red-700 dark:text-red-300">{formatRupiah(data.invoice.remainingIdr)}</p>
		</div>
		<div class="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
			<p class="text-xs text-slate-500">Status</p>
			<p class="mt-1 font-mono text-lg font-bold uppercase">{data.invoice.status}</p>
		</div>
	</section>

	<div class="grid gap-6 lg:grid-cols-2">
		<!-- Catat Pembayaran & Riwayat -->
		<section class="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Catat Pembayaran (DP / Cicilan / Lunas)
			</h2>

			{#if data.invoice.status === 'batal'}
				<p class="text-xs text-slate-500">Tagihan ini sudah dibatalkan.</p>
			{:else}
				<form method="POST" action="?/recordPayment" use:enhance class="space-y-3">
					<div class="grid gap-3 sm:grid-cols-2">
						<div>
							<label for="p-amt" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Nominal (Rp) *</label>
							<input id="p-amt" name="amountIdr" type="number" min={1} required value={data.invoice.remainingIdr || data.invoice.amountIdr} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
						</div>
						<div>
							<label for="p-date" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Tanggal Bayar *</label>
							<input id="p-date" name="paidAt" type="date" required value={data.today} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
						</div>
					</div>

					<div class="grid gap-3 sm:grid-cols-2">
						<div>
							<label for="p-method" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Metode</label>
							<select id="p-method" name="method" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
								<option value="Transfer Bank">Transfer Bank</option>
								<option value="QRIS">QRIS</option>
								<option value="Tunai">Tunai</option>
							</select>
						</div>
						<div>
							<label for="p-proof" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Tautan Bukti Transfer (opsional)</label>
							<input id="p-proof" name="proofUrl" type="url" placeholder="https://..." class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
						</div>
					</div>

					<div>
						<label for="p-notes" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Catatan Pembayaran</label>
						<input id="p-notes" name="notes" type="text" placeholder="DP 50% / Pelunasan" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>

					<button type="submit" class="min-h-[42px] w-full rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600">
						Simpan Pembayaran
					</button>
				</form>
			{/if}

			<div class="border-t border-slate-200 pt-4 dark:border-slate-800">
				<h3 class="text-xs font-semibold text-slate-700 uppercase dark:text-slate-300">
					Riwayat Pembayaran ({data.payments.length})
				</h3>
				{#if data.payments.length === 0}
					<p class="mt-2 text-xs text-slate-500">Belum ada pembayaran masuk.</p>
				{:else}
					<div class="mt-2 space-y-2">
						{#each data.payments as p}
							<div class="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-800">
								<div>
									<p class="font-mono font-bold">{formatRupiah(p.amountIdr)} ({p.method})</p>
									<p class="text-slate-500">{p.paidAt}{p.notes ? ` | ${p.notes}` : ''}</p>
								</div>
								<form method="POST" action="?/deletePayment" use:enhance>
									<input type="hidden" name="paymentId" value={p.id} />
									<button type="submit" class="rounded border border-red-200 px-2 py-1 text-red-700 dark:border-red-900 dark:text-red-300">
										Hapus
									</button>
								</form>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</section>

		<!-- Follow-Up WA 1-Klik & Log -->
		<section class="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Follow-Up WhatsApp & Log Tindak Lanjut
			</h2>

			<div class="flex flex-wrap gap-1.5">
				{#each data.waOptions as opt}
					<button
						type="button"
						onclick={() => onTemplateChange(opt.key)}
						class="min-h-[34px] rounded-lg px-2.5 text-xs font-semibold {selectedTemplateKey === opt.key
							? 'bg-teal-700 text-white'
							: 'border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'}"
					>
						{opt.label}
					</button>
				{/each}
			</div>

			<form method="POST" action="?/logFollowUp" use:enhance class="space-y-3">
				<input type="hidden" name="templateKey" value={selectedTemplateKey} />
				<textarea name="message" rows={3} bind:value={fuMessage} required class="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-950"></textarea>

				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<label for="f-prom" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Janji Bayar Tgl (opsional)</label>
						<input id="f-prom" name="promisedPayDate" type="date" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
					</div>
					<div>
						<label for="f-next" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Pengingat Follow-Up Tgl</label>
						<input id="f-next" name="nextFollowUpAt" type="date" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
					</div>
				</div>

				<div class="flex flex-wrap gap-2">
					{#if selectedWa?.link}
						<a
							href={selectedWa.link}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex min-h-[42px] items-center rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800"
						>
							Buka WhatsApp PIC
						</a>
					{/if}
					<button type="submit" class="min-h-[42px] rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200">
						Simpan Log Follow-Up
					</button>
				</div>
			</form>

			<div class="border-t border-slate-200 pt-4 dark:border-slate-800">
				<h3 class="text-xs font-semibold text-slate-700 uppercase dark:text-slate-300">
					Log Follow-Up Klien ({data.followUps.length})
				</h3>
				{#if data.followUps.length === 0}
					<p class="mt-2 text-xs text-slate-500">Belum ada riwayat follow-up.</p>
				{:else}
					<div class="mt-2 space-y-2">
						{#each data.followUps as f}
							<div class="rounded-xl border border-slate-200 p-2.5 text-xs dark:border-slate-800">
								<p class="font-mono text-[11px] text-slate-500">
									{f.createdAt.slice(0, 10)} ({f.channel})
									{#if f.promisedPayDate} | Janji bayar: {f.promisedPayDate}{/if}
									{#if f.nextFollowUpAt} | Follow-up: {f.nextFollowUpAt}{/if}
								</p>
								<p class="mt-1 text-slate-800 dark:text-slate-200">{f.message}</p>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</section>
	</div>
</div>
