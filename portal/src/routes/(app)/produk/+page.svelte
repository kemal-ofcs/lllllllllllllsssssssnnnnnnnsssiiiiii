<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let copiedKey = $state<string | null>(null);
	let snippetModalProduct = $state<{ code: string; publicKeyHex: string } | null>(null);
	let creating = $state(false);
	let importing = $state(false);

	const productsWithoutKey = $derived(data.products.filter((p) => !p.hasKey));

	async function copyText(id: string, value: string) {
		await navigator.clipboard.writeText(value);
		copiedKey = id;
		setTimeout(() => {
			if (copiedKey === id) copiedKey = null;
		}, 2000);
	}

	function downloadPem(code: string, pemContent: string) {
		const blob = new Blob([pemContent], { type: 'application/x-pem-file' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `${code}.pem`;
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
	}
</script>

<svelte:head>
	<title>Produk & Kunci | Portal Lisensi KOS</title>
</svelte:head>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') snippetModalProduct = null;
	}}
/>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-bold text-slate-900 dark:text-slate-100">
			Produk & Vault Kunci Ed25519
		</h1>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Kelola pasangan kunci per produk. Private key disimpan terenkripsi AES-256-GCM dan hanya didekripsi saat sesi signing dibuka.
		</p>
	</div>

	{#if form?.createdProduct}
		<div
			role="status"
			class="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100"
		>
			<h2 class="text-base font-bold">
				Produk {form.createdProduct.code} berhasil dibuat
			</h2>
			<p class="mt-1 text-sm">
				Unduh dan simpan cadangan berkas <code class="font-mono font-semibold">{form.createdProduct.code}.pem</code> di tempat aman sekarang. Kehilangan private key akan membuat lisensi yang sudah beredar tidak dapat diperpanjang.
			</p>
			<div class="mt-4 flex flex-wrap gap-3">
				<button
					type="button"
					onclick={() =>
						form?.createdProduct &&
						downloadPem(form.createdProduct.code, form.createdProduct.pemBackup)}
					class="min-h-[44px] rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
				>
					Unduh Cadangan {form.createdProduct.code}.pem
				</button>
				<button
					type="button"
					onclick={() =>
						form?.createdProduct &&
						copyText('created-pk', form.createdProduct.publicKey)}
					class="min-h-[44px] rounded-xl border border-emerald-400 bg-white px-4 py-2 text-sm font-medium text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-200 dark:hover:bg-slate-800"
				>
					{copiedKey === 'created-pk' ? 'Public Key Disalin' : 'Salin Public Key'}
				</button>
			</div>
		</div>
	{/if}

	{#if form?.importedProductCode}
		<div
			role="status"
			class="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100"
		>
			Kunci privat untuk produk <span class="font-mono font-bold">{form.importedProductCode}</span> berhasil diverifikasi dan disimpan terenkripsi ke vault.
		</div>
	{/if}

	<!-- Daftar Produk -->
	<section class="space-y-3">
		<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
			Daftar Produk Terdaftar ({data.products.length})
		</h2>

		{#if data.products.length === 0}
			<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
				<p class="text-sm font-medium text-slate-700 dark:text-slate-300">
					Belum ada produk terdaftar.
				</p>
				<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
					Gunakan form Buat Produk Baru di bawah atau jalankan skrip migrasi data lama.
				</p>
			</div>
		{:else}
			<div class="grid gap-4">
				{#each data.products as prod}
					<article class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
						<div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
							<div>
								<div class="flex flex-wrap items-center gap-2">
									<span class="font-mono text-sm font-bold text-teal-700 dark:text-teal-300">
										{prod.code}
									</span>
									<span
										class="rounded-md px-2 py-0.5 text-xs font-semibold {prod.hasKey
											? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
											: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'}"
									>
										{prod.hasKey ? 'Vault Terenkripsi Siap' : 'Kunci Belum Diimpor'}
									</span>
								</div>
								<h3 class="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
									{prod.name}
								</h3>
								<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
									{prod.subCount} langganan aktif/riwayat, {prod.licCount} lisensi diterbitkan
								</p>
							</div>

							<div class="flex flex-wrap gap-2">
								<button
									type="button"
									onclick={() => copyText(prod.code, prod.publicKeyHex)}
									class="min-h-[40px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
								>
									{copiedKey === prod.code ? 'Tersalin!' : 'Salin Public Key'}
								</button>
								<button
									type="button"
									onclick={() =>
										(snippetModalProduct = {
											code: prod.code,
											publicKeyHex: prod.publicKeyHex
										})}
									class="min-h-[40px] rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200 dark:hover:bg-teal-900/60"
								>
									Snippet Kode Klien
								</button>
							</div>
						</div>

						<div class="mt-3 rounded-xl bg-slate-50 px-3 py-2 font-mono text-xs break-all text-slate-700 select-all dark:bg-slate-950 dark:text-slate-300">
							{prod.publicKeyHex}
						</div>
					</article>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Form Buat Produk & Impor PEM -->
	<div class="grid gap-6 lg:grid-cols-2">
		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Buat Produk Baru (Keygen Ed25519)
			</h2>
			<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
				Membuat pasangan kunci baru dan mengenkripsi private key di vault Turso.
			</p>

			{#if form?.createError}
				<div
					role="alert"
					class="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
				>
					{form.createError}
				</div>
			{/if}

			<form
				method="POST"
				action="?/createProduct"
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
					<label for="code" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
						Kode Produk (pola: kos-nama)
					</label>
					<input
						id="code"
						name="code"
						type="text"
						required
						value={form && 'code' in form ? form.code : ''}
						placeholder="kos-kasir"
						class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					/>
				</div>

				<div>
					<label for="name" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
						Nama Produk
					</label>
					<input
						id="name"
						name="name"
						type="text"
						required
						value={form && 'name' in form ? form.name : ''}
						placeholder="Kasir Kemal Office Studio"
						class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					/>
				</div>

				<div>
					<label for="create-pass" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
						Passphrase Signing {data.signingUnlocked ? '(opsional, pakai sesi terbuka)' : '(min. 12 karakter)'}
					</label>
					<input
						id="create-pass"
						name="passphrase"
						type="password"
						required={!data.signingUnlocked}
						minlength={12}
						placeholder={data.signingUnlocked ? 'Kosongkan untuk pakai sesi aktif' : ''}
						class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
					/>
				</div>

				<button
					type="submit"
					disabled={creating}
					class="min-h-[44px] w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
				>
					{creating ? 'Membuat Kunci...' : 'Buat Produk & Generate Kunci'}
				</button>
			</form>
		</section>

		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Impor Kunci .pem Produk Lama
			</h2>
			<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
				Unggah berkas <code class="font-mono">.pem</code> dari folder <code class="font-mono">kunci/</code> untuk mengaktifkan penerbitan lisensi produk lama dari web.
			</p>

			{#if form?.importError}
				<div
					role="alert"
					class="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
				>
					{form.importError}
				</div>
			{/if}

			{#if data.products.length === 0}
				<p class="mt-4 text-xs text-slate-500 dark:text-slate-400">
					Belum ada produk yang terdaftar untuk diimpor kuncinya.
				</p>
			{:else}
				<form
					method="POST"
					action="?/importPem"
					enctype="multipart/form-data"
					use:enhance={() => {
						importing = true;
						return async ({ update }) => {
							importing = false;
							await update();
						};
					}}
					class="mt-4 space-y-3.5"
				>
					<div>
						<label for="productCode" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
							Pilih Produk ({productsWithoutKey.length} belum ada kunci)
						</label>
						<select
							id="productCode"
							name="productCode"
							required
							class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
						>
							{#each data.products as prod}
								<option value={prod.code}>
									{prod.code} ({prod.hasKey ? 'Sudah ada kunci' : 'Belum diimpor'})
								</option>
							{/each}
						</select>
					</div>

					<div>
						<label for="pemFile" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
							Berkas Private Key (.pem)
						</label>
						<input
							id="pemFile"
							name="pemFile"
							type="file"
							accept=".pem"
							required
							class="mt-1 block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-200 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-200"
						/>
					</div>

					<div>
						<label for="legacyPassphrase" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
							Passphrase Berkas .pem Lama
						</label>
						<input
							id="legacyPassphrase"
							name="legacyPassphrase"
							type="password"
							required
							class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
						/>
					</div>

					<div>
						<label for="signingPassphrase" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
							Passphrase Signing Portal {data.signingUnlocked ? '(opsional, pakai sesi terbuka)' : '(min. 12 karakter)'}
						</label>
						<input
							id="signingPassphrase"
							name="signingPassphrase"
							type="password"
							required={!data.signingUnlocked}
							minlength={12}
							placeholder={data.signingUnlocked ? 'Kosongkan untuk pakai sesi aktif' : ''}
							class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
						/>
					</div>

					<button
						type="submit"
						disabled={importing}
						class="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
					>
						{importing ? 'Memverifikasi & Mengimpor...' : 'Verifikasi & Simpan ke Vault'}
					</button>
				</form>
			{/if}
		</section>
	</div>
</div>

<!-- Modal Snippet Kode Klien -->
{#if snippetModalProduct}
	<div
		class="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4"
		role="dialog"
		aria-modal="true"
		aria-labelledby="snippet-title"
	>
		<div class="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
			<div class="flex items-start justify-between gap-3">
				<div>
					<h2 id="snippet-title" class="text-lg font-bold text-slate-900 dark:text-slate-100">
						Snippet Public Key ({snippetModalProduct.code})
					</h2>
					<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
						Tempel konstanta ini pada pemeriksa Rust dan TypeScript aplikasi klien.
					</p>
				</div>
				<button
					type="button"
					onclick={() => (snippetModalProduct = null)}
					class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
				>
					Tutup
				</button>
			</div>

			<div class="mt-4 space-y-4">
				<div>
					<p class="text-xs font-semibold text-slate-700 dark:text-slate-300">
						Rust (license.rs)
					</p>
					<pre class="mt-1 overflow-x-auto rounded-xl bg-slate-900 p-3 font-mono text-xs text-slate-100"><code>const PRODUCT_CODE: &str = "{snippetModalProduct.code}";
const PRODUCT_PUBLIC_KEY_HEX: &str = "{snippetModalProduct.publicKeyHex}";</code></pre>
				</div>

				<div>
					<p class="text-xs font-semibold text-slate-700 dark:text-slate-300">
						TypeScript (server/license.ts)
					</p>
					<pre class="mt-1 overflow-x-auto rounded-xl bg-slate-900 p-3 font-mono text-xs text-slate-100"><code>export const PRODUCT_CODE = "{snippetModalProduct.code}";
export const PRODUCT_PUBLIC_KEY_HEX = "{snippetModalProduct.publicKeyHex}";</code></pre>
				</div>
			</div>
		</div>
	</div>
{/if}
