<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: import('svelte').Snippet } = $props();

	let sidebarCollapsed = $state(false);
	let mobileMenuOpen = $state(false);
	let unlockModalOpen = $state(false);
	let unlockPassphrase = $state('');
	let unlockError = $state('');
	let unlockBusy = $state(false);
	let isDark = $state(false);
	let nowMs = $state(Date.now());

	// Command Palette (Ctrl+K / Cmd+K)
	let paletteOpen = $state(false);
	let searchQuery = $state('');
	let searchBusy = $state(false);
	let searchResults = $state<{
		clients: Array<{ id: string; name: string; category: string; city: string | null; picName: string | null }>;
		licenses: Array<{
			uid: string;
			licenseCode: string;
			productCode: string;
			holderName: string;
			issuedDate: string;
			isLegacyDuplicate: boolean;
		}>;
		devices: Array<{
			deviceCode: string;
			deviceType: string;
			humanLabel: string | null;
			clientId: string;
			clientName: string;
		}>;
	}>({ clients: [], licenses: [], devices: [] });
	let searchTimer: ReturnType<typeof setTimeout> | null = null;

	$effect(() => {
		isDark = document.documentElement.classList.contains('dark');
		const timer = setInterval(() => {
			nowMs = Date.now();
		}, 15_000);
		return () => clearInterval(timer);
	});

	const remainingMinutes = $derived(
		data.signingUnlocked && data.signingExpiresAt
			? Math.max(1, Math.ceil((data.signingExpiresAt - nowMs) / 60_000))
			: 0
	);

	const operationalNav = [
		{ href: '/', label: 'Beranda', short: 'BR' },
		{ href: '/klien', label: 'Klien', short: 'KL' },
		{ href: '/tagihan', label: 'Tagihan', short: 'TG' },
		{ href: '/lisensi', label: 'Lisensi', short: 'LS' },
		{ href: '/terbit', label: 'Terbit Cepat', short: 'TB' },
		{ href: '/bulk', label: 'Bulk Generate', short: 'BK' },
		{ href: '/periksa', label: 'Periksa', short: 'PR' }
	];

	const systemNav = [
		{ href: '/produk', label: 'Produk & Kunci', short: 'PK' },
		{ href: '/pengaturan', label: 'Pengaturan', short: 'PG' },
		{ href: '/keamanan', label: 'Keamanan', short: 'KM' }
	];

	function isActive(href: string): boolean {
		const current = page.url.pathname;
		return href === '/' ? current === '/' : current.startsWith(href);
	}

	function toggleTheme() {
		const next = !isDark;
		isDark = next;
		document.documentElement.classList.toggle('dark', next);
		try {
			localStorage.setItem('kos-theme', next ? 'dark' : 'light');
		} catch {}
	}

	async function submitUnlock(e: SubmitEvent) {
		e.preventDefault();
		unlockError = '';
		unlockBusy = true;
		try {
			const res = await fetch('/api/signing/unlock', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ passphrase: unlockPassphrase })
			});
			const body = (await res.json()) as { ok?: boolean; error?: string };
			if (!res.ok || !body.ok) {
				unlockError = body.error || 'Gagal membuka sesi signing.';
				return;
			}
			unlockPassphrase = '';
			unlockModalOpen = false;
			await invalidateAll();
		} catch {
			unlockError = 'Terjadi gangguan jaringan saat membuka sesi signing.';
		} finally {
			unlockBusy = false;
		}
	}

	async function lockSigning() {
		await fetch('/api/signing/lock', { method: 'POST' });
		await invalidateAll();
	}

	function openPalette() {
		paletteOpen = true;
		searchQuery = '';
		searchResults = { clients: [], licenses: [], devices: [] };
	}

	function handleSearchInput(val: string) {
		searchQuery = val;
		if (searchTimer) clearTimeout(searchTimer);
		if (val.trim().length < 2) {
			searchResults = { clients: [], licenses: [], devices: [] };
			return;
		}
		searchTimer = setTimeout(async () => {
			searchBusy = true;
			try {
				const res = await fetch(`/api/search?q=${encodeURIComponent(val.trim())}`);
				if (res.ok) {
					searchResults = await res.json();
				}
			} finally {
				searchBusy = false;
			}
		}, 180);
	}

	function navigateFromPalette(href: string) {
		paletteOpen = false;
		goto(href);
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			if (paletteOpen) {
				paletteOpen = false;
			} else {
				openPalette();
			}
			return;
		}
		if (e.key === 'Escape') {
			if (paletteOpen) paletteOpen = false;
			if (unlockModalOpen) unlockModalOpen = false;
			if (mobileMenuOpen) mobileMenuOpen = false;
		}
	}
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div class="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
	<div class="flex min-h-screen">
		<!-- Sidebar Desktop -->
		<aside
			class="hidden border-r border-slate-200 bg-white md:flex md:flex-col dark:border-slate-800 dark:bg-slate-900 {sidebarCollapsed
				? 'w-20'
				: 'w-64'} transition-[width] duration-150"
		>
			<div class="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
				{#if !sidebarCollapsed}
					<div>
						<p class="text-xs font-semibold tracking-wider text-teal-700 uppercase dark:text-teal-400">
							KOS Lisensi
						</p>
						<p class="text-xs text-slate-500 dark:text-slate-400">Portal Kendali</p>
					</div>
				{:else}
					<span class="mx-auto text-sm font-bold text-teal-700 dark:text-teal-400">KOS</span>
				{/if}

				<button
					type="button"
					onclick={() => (sidebarCollapsed = !sidebarCollapsed)}
					aria-expanded={!sidebarCollapsed}
					aria-label={sidebarCollapsed ? 'Lebarkan sidebar' : 'Ciutkan sidebar'}
					class="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
				>
					{sidebarCollapsed ? '>>' : '<<'}
				</button>
			</div>

			<nav aria-label="Navigasi utama" class="flex-1 space-y-5 p-3">
				<div class="space-y-1">
					{#if !sidebarCollapsed}
						<p class="px-3 pb-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
							Operasional
						</p>
					{/if}
					{#each operationalNav as item}
						<a
							href={item.href}
							aria-current={isActive(item.href) ? 'page' : undefined}
							title={item.label}
							class="flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition {isActive(
								item.href
							)
								? 'bg-teal-50 font-semibold text-teal-800 ring-1 ring-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:ring-teal-800'
								: 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}"
						>
							<span
								class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
								aria-hidden="true"
							>
								{item.short}
							</span>
							{#if !sidebarCollapsed}
								<span class="truncate">{item.label}</span>
							{/if}
						</a>
					{/each}
				</div>

				<div class="space-y-1">
					{#if !sidebarCollapsed}
						<p class="px-3 pb-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
							Sistem
						</p>
					{/if}
					{#each systemNav as item}
						<a
							href={item.href}
							aria-current={isActive(item.href) ? 'page' : undefined}
							title={item.label}
							class="flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition {isActive(
								item.href
							)
								? 'bg-teal-50 font-semibold text-teal-800 ring-1 ring-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:ring-teal-800'
								: 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}"
						>
							<span
								class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
								aria-hidden="true"
							>
								{item.short}
							</span>
							{#if !sidebarCollapsed}
								<span class="truncate">{item.label}</span>
							{/if}
						</a>
					{/each}
				</div>
			</nav>

			{#if !sidebarCollapsed}
				<div class="border-t border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
					<p class="truncate font-medium text-slate-800 dark:text-slate-200">{data.user.name}</p>
					<p class="truncate">{data.user.email}</p>
				</div>
			{/if}
		</aside>

		<!-- Konten Utama -->
		<div class="flex min-w-0 flex-1 flex-col pb-24 md:pb-0">
			<header class="sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
				<div class="flex items-center gap-2">
					<span class="text-sm font-bold text-teal-700 md:hidden dark:text-teal-400">KOS</span>
					<button
						type="button"
						onclick={openPalette}
						class="flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
					>
						<span>Cari klien / lisensi...</span>
						<kbd class="hidden rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] sm:inline dark:border-slate-600 dark:bg-slate-900">
							Ctrl+K
						</kbd>
					</button>
				</div>

				<div class="flex items-center gap-2">
					{#if data.signingUnlocked}
						<div class="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
							<span class="hidden sm:inline">Signing Terbuka ({remainingMinutes} mnt)</span>
							<span class="sm:hidden">{remainingMinutes}m</span>
							<button
								type="button"
								onclick={lockSigning}
								class="rounded bg-emerald-700 px-2 py-0.5 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
							>
								Kunci
							</button>
						</div>
					{:else}
						<button
							type="button"
							onclick={() => {
								unlockError = '';
								unlockModalOpen = true;
							}}
							class="min-h-[38px] rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
						>
							Buka Signing
						</button>
					{/if}

					<button
						type="button"
						onclick={toggleTheme}
						aria-label={isDark ? 'Ubah ke mode terang' : 'Ubah ke mode gelap'}
						class="min-h-[38px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
					>
						{isDark ? 'Terang' : 'Gelap'}
					</button>

					<form method="POST" action="/logout" class="hidden sm:block">
						<button
							type="submit"
							class="min-h-[38px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
						>
							Keluar
						</button>
					</form>
				</div>
			</header>

			<main class="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
				{@render children()}
			</main>
		</div>
	</div>

	<!-- Bottom Nav Mobile (5 slot) -->
	<nav
		aria-label="Navigasi seluler"
		class="fixed right-0 bottom-0 left-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white md:hidden dark:border-slate-800 dark:bg-slate-900"
	>
		<a
			href="/"
			aria-current={isActive('/') ? 'page' : undefined}
			class="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium {isActive('/')
				? 'text-teal-700 dark:text-teal-300'
				: 'text-slate-600 dark:text-slate-400'}"
		>
			<span class="font-mono font-bold" aria-hidden="true">BR</span>
			<span>Beranda</span>
		</a>
		<a
			href="/klien"
			aria-current={isActive('/klien') ? 'page' : undefined}
			class="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium {isActive('/klien')
				? 'text-teal-700 dark:text-teal-300'
				: 'text-slate-600 dark:text-slate-400'}"
		>
			<span class="font-mono font-bold" aria-hidden="true">KL</span>
			<span>Klien</span>
		</a>
		<a
			href="/terbit"
			aria-current={isActive('/terbit') ? 'page' : undefined}
			class="flex min-h-[56px] flex-col items-center justify-center gap-0.5 bg-teal-700 text-[11px] font-semibold text-white dark:bg-teal-600"
		>
			<span class="font-mono text-sm font-bold" aria-hidden="true">+</span>
			<span>Terbit</span>
		</a>
		<a
			href="/lisensi"
			aria-current={isActive('/lisensi') ? 'page' : undefined}
			class="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium {isActive('/lisensi')
				? 'text-teal-700 dark:text-teal-300'
				: 'text-slate-600 dark:text-slate-400'}"
		>
			<span class="font-mono font-bold" aria-hidden="true">LS</span>
			<span>Lisensi</span>
		</a>
		<button
			type="button"
			onclick={() => (mobileMenuOpen = true)}
			aria-expanded={mobileMenuOpen}
			class="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400"
		>
			<span class="font-mono font-bold" aria-hidden="true">...</span>
			<span>Lainnya</span>
		</button>
	</nav>

	<!-- Sheet Menu Mobile -->
	{#if mobileMenuOpen}
		<div
			class="fixed inset-0 z-40 flex items-end bg-slate-950/60 md:hidden"
			role="dialog"
			aria-modal="true"
			aria-label="Menu lainnya"
		>
			<div class="w-full rounded-t-2xl border-t border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
				<div class="mb-4 flex items-center justify-between">
					<p class="text-sm font-bold text-slate-900 dark:text-slate-100">Menu Tambahan</p>
					<button
						type="button"
						onclick={() => (mobileMenuOpen = false)}
						class="min-h-[40px] rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
					>
						Tutup
					</button>
				</div>
				<div class="grid grid-cols-2 gap-2.5">
					<a
						href="/tagihan"
						onclick={() => (mobileMenuOpen = false)}
						class="flex min-h-[48px] items-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-800 dark:border-slate-700 dark:text-slate-200"
					>
						Tagihan & PDF
					</a>
					<a
						href="/bulk"
						onclick={() => (mobileMenuOpen = false)}
						class="flex min-h-[48px] items-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-800 dark:border-slate-700 dark:text-slate-200"
					>
						Bulk Generate
					</a>
					<a
						href="/periksa"
						onclick={() => (mobileMenuOpen = false)}
						class="flex min-h-[48px] items-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-800 dark:border-slate-700 dark:text-slate-200"
					>
						Periksa LIS1
					</a>
					<a
						href="/produk"
						onclick={() => (mobileMenuOpen = false)}
						class="flex min-h-[48px] items-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-800 dark:border-slate-700 dark:text-slate-200"
					>
						Produk & Kunci
					</a>
					<a
						href="/pengaturan"
						onclick={() => (mobileMenuOpen = false)}
						class="flex min-h-[48px] items-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-800 dark:border-slate-700 dark:text-slate-200"
					>
						Pengaturan
					</a>
					<a
						href="/keamanan"
						onclick={() => (mobileMenuOpen = false)}
						class="flex min-h-[48px] items-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-800 dark:border-slate-700 dark:text-slate-200"
					>
						Keamanan
					</a>
				</div>
				<form method="POST" action="/logout" class="mt-4">
					<button
						type="submit"
						class="min-h-[44px] w-full rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
					>
						Keluar ({data.user.name})
					</button>
				</form>
			</div>
		</div>
	{/if}

	<!-- Command Palette (Ctrl+K) -->
	{#if paletteOpen}
		<div
			class="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-4 pt-16"
			role="dialog"
			aria-modal="true"
			aria-labelledby="palette-title"
		>
			<div class="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
				<div class="flex items-center gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
					<input
						id="palette-title"
						type="search"
						value={searchQuery}
						oninput={(e) => handleSearchInput(e.currentTarget.value)}
						placeholder="Ketik nama instansi, ID lisensi (LIS-2026-...), atau kode perangkat..."
						class="w-full bg-transparent text-sm text-slate-900 focus:outline-none dark:text-slate-100"
					/>
					<button
						type="button"
						onclick={() => (paletteOpen = false)}
						class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
					>
						Esc
					</button>
				</div>

				<div class="max-h-96 overflow-y-auto p-3">
					{#if searchQuery.trim().length < 2}
						<p class="px-2 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
							Masukkan minimal 2 karakter untuk mencari instansi, lisensi, atau perangkat.
						</p>
					{:else if searchBusy}
						<p class="px-2 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
							Mencari...
						</p>
					{:else if searchResults.clients.length === 0 && searchResults.licenses.length === 0 && searchResults.devices.length === 0}
						<p class="px-2 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
							Tidak ada hasil yang cocok untuk "{searchQuery}".
						</p>
					{:else}
						{#if searchResults.clients.length > 0}
							<p class="px-2 pt-1 pb-1 text-[11px] font-semibold text-slate-400 uppercase">Instansi</p>
							{#each searchResults.clients as c}
								<button
									type="button"
									onclick={() => navigateFromPalette(`/klien/${c.id}`)}
									class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
								>
									<span class="font-medium text-slate-900 dark:text-slate-100">{c.name}</span>
									<span class="text-xs text-slate-500 dark:text-slate-400">{c.category}</span>
								</button>
							{/each}
						{/if}

						{#if searchResults.licenses.length > 0}
							<p class="px-2 pt-3 pb-1 text-[11px] font-semibold text-slate-400 uppercase">Lisensi</p>
							{#each searchResults.licenses as l}
								<button
									type="button"
									onclick={() =>
										navigateFromPalette(
											l.isLegacyDuplicate ? '/lisensi' : `/lisensi/${l.uid}/perpanjang`
										)}
									class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
								>
									<span>
										<span class="font-mono text-xs font-bold text-teal-700 dark:text-teal-300">
											{l.licenseCode}
										</span>
										<span class="ml-2 text-slate-800 dark:text-slate-200">{l.holderName}</span>
									</span>
									<span class="font-mono text-xs text-slate-500 dark:text-slate-400">{l.productCode}</span>
								</button>
							{/each}
						{/if}

						{#if searchResults.devices.length > 0}
							<p class="px-2 pt-3 pb-1 text-[11px] font-semibold text-slate-400 uppercase">Perangkat</p>
							{#each searchResults.devices as d}
								<button
									type="button"
									onclick={() => navigateFromPalette(`/klien/${d.clientId}`)}
									class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
								>
									<span>
										<span class="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
											{d.deviceCode}
										</span>
										{#if d.humanLabel}
											<span class="ml-2 text-xs text-slate-600 dark:text-slate-400">({d.humanLabel})</span>
										{/if}
									</span>
									<span class="text-xs text-slate-500 dark:text-slate-400">{d.clientName}</span>
								</button>
							{/each}
						{/if}
					{/if}
				</div>
			</div>
		</div>
	{/if}

	<!-- Modal Unlock Passphrase -->
	{#if unlockModalOpen}
		<div
			class="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4"
			role="dialog"
			aria-modal="true"
			aria-labelledby="unlock-modal-title"
		>
			<div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
				<div class="flex items-start justify-between gap-3">
					<div>
						<h2 id="unlock-modal-title" class="text-lg font-bold text-slate-900 dark:text-slate-100">
							Buka Sesi Signing (15 Menit)
						</h2>
						<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
							Passphrase disimpan terenkripsi sementara di cookie sesi dan tidak pernah ditulis ke database.
						</p>
					</div>
					<button
						type="button"
						onclick={() => (unlockModalOpen = false)}
						aria-label="Tutup modal"
						class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
					>
						Tutup
					</button>
				</div>

				{#if unlockError}
					<div
						role="alert"
						class="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
					>
						{unlockError}
					</div>
				{/if}

				<form onsubmit={submitUnlock} class="mt-4 space-y-4">
					<div>
						<label
							for="unlock-passphrase"
							class="block text-sm font-medium text-slate-700 dark:text-slate-300"
						>
							Passphrase Signing (min. 12 karakter)
						</label>
						<input
							id="unlock-passphrase"
							type="password"
							required
							minlength={12}
							bind:value={unlockPassphrase}
							class="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
						/>
					</div>

					<div class="flex justify-end gap-2">
						<button
							type="button"
							onclick={() => (unlockModalOpen = false)}
							class="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
						>
							Batal
						</button>
						<button
							type="submit"
							disabled={unlockBusy}
							class="min-h-[44px] rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
						>
							{unlockBusy ? 'Membuka...' : 'Buka Sesi'}
						</button>
					</div>
				</form>
			</div>
		</div>
	{/if}
</div>
