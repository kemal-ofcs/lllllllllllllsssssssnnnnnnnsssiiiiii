<script lang="ts">
	import { enhance } from '$app/forms';
	import { KATEGORI_KLIEN, STATUS_LANGGANAN } from '$lib/utils/detect';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let modalOpen = $state(false);
	let creating = $state(false);

	function statusBadgeClass(status: string): string {
		if (status === 'aktif') {
			return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
		}
		if (status === 'trial') {
			return 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300';
		}
		if (status === 'akan_habis') {
			return 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
		}
		if (status === 'menunggak' || status === 'suspended') {
			return 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300';
		}
		return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
	}
</script>

<svelte:head>
	<title>Klien & Instansi | Portal Lisensi KOS</title>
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
				Instansi & Klien
			</h1>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Kelola profil instansi, PIC WhatsApp, langganan per produk, perangkat berlabel, dan domain web.
			</p>
		</div>
		<button
			type="button"
			onclick={() => (modalOpen = true)}
			class="min-h-[44px] rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
		>
			+ Tambah Instansi
		</button>
	</div>

	{#if form?.error}
		<div
			role="alert"
			class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
		>
			{form.error}
		</div>
	{/if}

	<!-- Filter -->
	<form
		method="GET"
		class="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
	>
		<input
			type="search"
			name="q"
			value={data.filters.q}
			placeholder="Cari nama, PIC, kota, perangkat, ID..."
			aria-label="Cari klien"
			class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
		/>
		<select
			name="category"
			aria-label="Filter kategori"
			class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
		>
			<option value="">Semua Kategori</option>
			{#each KATEGORI_KLIEN as kat}
				<option value={kat} selected={data.filters.category === kat}>{kat}</option>
			{/each}
		</select>
		<div class="flex gap-2">
			<select
				name="status"
				aria-label="Filter status langganan"
				class="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
			>
				<option value="">Semua Status</option>
				{#each STATUS_LANGGANAN as st}
					<option value={st} selected={data.filters.status === st}>{st}</option>
				{/each}
			</select>
			<button
				type="submit"
				class="min-h-[40px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
			>
				Filter
			</button>
		</div>
	</form>

	<!-- Daftar Klien -->
	{#if data.clients.length === 0}
		<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
			<p class="text-sm font-medium text-slate-700 dark:text-slate-300">
				Tidak ada instansi yang cocok dengan filter saat ini.
			</p>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
				Ubah kata kunci pencarian atau tambah instansi baru.
			</p>
		</div>
	{:else}
		<div class="grid gap-3">
			{#each data.clients as client}
				<article class="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
					<div class="min-w-0 space-y-1.5">
						<div class="flex flex-wrap items-center gap-2">
							<a
								href="/klien/{client.id}"
								class="text-base font-bold text-slate-900 hover:text-teal-700 hover:underline dark:text-slate-100 dark:hover:text-teal-300"
							>
								{client.name}
							</a>
							<span class="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
								{client.category}
							</span>
						</div>

						<p class="text-xs text-slate-600 dark:text-slate-400">
							{#if client.picName}PIC: {client.picName}{/if}
							{#if client.picWa} ({client.picWa}){/if}
							{#if client.city} | {client.city}{/if}
							{#if !client.picName && !client.city}
								Belum ada detail kontak PIC
							{/if}
						</p>

						<div class="flex flex-wrap items-center gap-2 pt-0.5">
							{#each client.subscriptions as sub}
								<span class="rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold {statusBadgeClass(sub.status)}">
									{sub.productCode}: {sub.status}
								</span>
							{/each}
							<span class="text-xs text-slate-500 dark:text-slate-400">
								{client.devCount} perangkat aktif, {client.licCount} lisensi
							</span>
						</div>
					</div>

					<div class="flex flex-wrap items-center gap-2">
						{#if client.waLink}
							<a
								href={client.waLink}
								target="_blank"
								rel="noopener noreferrer"
								class="inline-flex min-h-[40px] items-center rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
							>
								WA PIC
							</a>
						{/if}
						<a
							href="/terbit?clientId={client.id}"
							class="inline-flex min-h-[40px] items-center rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
						>
							+ Terbit
						</a>
						<a
							href="/klien/{client.id}"
							class="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
						>
							Detail
						</a>
					</div>
				</article>
			{/each}
		</div>
	{/if}
</div>

{#if modalOpen}
	<div
		class="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4"
		role="dialog"
		aria-modal="true"
		aria-labelledby="add-client-title"
	>
		<div class="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
			<div class="flex items-center justify-between">
				<h2 id="add-client-title" class="text-lg font-bold text-slate-900 dark:text-slate-100">
					Tambah Instansi Baru
				</h2>
				<button
					type="button"
					onclick={() => (modalOpen = false)}
					class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
				>
					Tutup
				</button>
			</div>

			<form
				method="POST"
				action="?/createClient"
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
					<label for="c-name" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
						Nama Instansi *
					</label>
					<input
						id="c-name"
						name="name"
						type="text"
						required
						maxlength={120}
						placeholder="Contoh: SMK Negeri 1 Bandung"
						class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					/>
				</div>

				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<label for="c-cat" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
							Kategori
						</label>
						<select
							id="c-cat"
							name="category"
							class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
						>
							{#each KATEGORI_KLIEN as kat}
								<option value={kat}>{kat}</option>
							{/each}
						</select>
					</div>
					<div>
						<label for="c-city" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
							Kota / Kabupaten
						</label>
						<input
							id="c-city"
							name="city"
							type="text"
							placeholder="Bandung"
							class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
						/>
					</div>
				</div>

				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<label for="c-pic" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
							Nama PIC
						</label>
						<input
							id="c-pic"
							name="picName"
							type="text"
							placeholder="Nama penanggung jawab"
							class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
						/>
					</div>
					<div>
						<label for="c-wa" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
							Nomor WhatsApp (08... / 628...)
						</label>
						<input
							id="c-wa"
							name="picWa"
							type="tel"
							placeholder="081234567890"
							class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
						/>
					</div>
				</div>

				<div>
					<label for="c-email" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
						Email
					</label>
					<input
						id="c-email"
						name="email"
						type="email"
						placeholder="email@instansi.sch.id"
						class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					/>
				</div>

				<div>
					<label for="c-notes" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
						Catatan Internal
					</label>
					<textarea
						id="c-notes"
						name="notes"
						rows={2}
						class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					></textarea>
				</div>

				<div class="flex justify-end gap-2 pt-2">
					<button
						type="button"
						onclick={() => (modalOpen = false)}
						class="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
					>
						Batal
					</button>
					<button
						type="submit"
						disabled={creating}
						class="min-h-[44px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
					>
						{creating ? 'Menyimpan...' : 'Simpan Instansi'}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
