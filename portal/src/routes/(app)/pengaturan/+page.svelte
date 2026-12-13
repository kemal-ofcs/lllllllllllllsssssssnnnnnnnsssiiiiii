<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let testBusy = $state(false);
	let testResult = $state<string | null>(null);
	let testMeta = $state<string | null>(null);

	async function runNotifyTest(dryRun: boolean) {
		testBusy = true;
		testResult = null;
		testMeta = null;
		try {
			const res = await fetch('/api/cron/daily-summary', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ dryRun })
			});
			const body = await res.json();
			testResult = body.textMessage ?? body.error ?? 'Selesai.';
			if (!dryRun && body.ok) {
				testMeta = `Telegram: ${body.telegramSent ? 'Terkirim' : 'Tidak dikonfigurasi/Gagal'} | Webhook: ${body.webhookSent ? 'Terkirim' : 'Tidak dikonfigurasi/Gagal'}${body.errors?.length ? ` | Error: ${body.errors.join(', ')}` : ''}`;
			}
		} catch {
			testResult = 'Gagal menghubungi endpoint ringkasan harian.';
		} finally {
			testBusy = false;
		}
	}
</script>

<svelte:head>
	<title>Pengaturan & Backup | Portal Lisensi KOS</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-bold text-slate-900 dark:text-slate-100">
			Pengaturan Portal, Notifikasi & Backup
		</h1>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Konfigurasi kop invoice PDF, template pesan WhatsApp, pengingat cron harian, dan unduh backup penuh.
		</p>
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

	<!-- Backup & Disaster Recovery -->
	<section class="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
		<div>
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Backup & Disaster Recovery
			</h2>
			<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
				Ekspor 1 arsip ZIP berisi seluruh data database (JSON terstruktur + kunci terenkripsi) dan semua berkas .lic.
			</p>
		</div>
		<a
			href="/api/backup/export"
			class="inline-flex min-h-[44px] shrink-0 items-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
		>
			Unduh Backup Penuh (.zip)
		</a>
	</section>

	<div class="grid gap-6 lg:grid-cols-2">
		<!-- Profil Invoice & Rekening -->
		<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
				Profil Invoice PDF & Rekening Bank
			</h2>
			<form method="POST" action="?/saveBillingProfile" use:enhance class="mt-4 space-y-3">
				<div>
					<label for="bp-name" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Nama Usaha</label>
					<input id="bp-name" name="companyName" type="text" required value={data.billingProfile.companyName} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
				</div>
				<div>
					<label for="bp-tag" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Tagline</label>
					<input id="bp-tag" name="tagline" type="text" value={data.billingProfile.tagline} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
				</div>
				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<label for="bp-phone" class="block text-xs font-medium text-slate-700 dark:text-slate-300">No. WA / Telepon</label>
						<input id="bp-phone" name="phone" type="text" value={data.billingProfile.phone} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
					<div>
						<label for="bp-email" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Email</label>
						<input id="bp-email" name="email" type="email" value={data.billingProfile.email} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
					</div>
				</div>
				<div>
					<label for="bp-bank" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Info Rekening Transfer</label>
					<input id="bp-bank" name="bankInfo" type="text" value={data.billingProfile.bankInfo} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
				</div>
				<div>
					<label for="bp-foot" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Catatan Bawah Invoice</label>
					<input id="bp-foot" name="footerNote" type="text" value={data.billingProfile.footerNote} class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
				</div>
				<button type="submit" class="min-h-[42px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600">
					Simpan Profil Invoice
				</button>
			</form>
		</section>

		<!-- Notifikasi Harian Telegram / Webhook -->
		<section class="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
			<div>
				<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
					Pengingat Harian Owner (Cron 08:00 WIB)
				</h2>
				<p class="mt-1 text-xs text-slate-500">
					Bisa diisi di sini atau melalui env <code class="font-mono">TELEGRAM_BOT_TOKEN</code>, <code class="font-mono">TELEGRAM_CHAT_ID</code>, dan <code class="font-mono">WA_WEBHOOK_URL</code>.
				</p>
			</div>

			<form method="POST" action="?/saveNotifyConfig" use:enhance class="space-y-3">
				<div>
					<label for="nc-tok" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Telegram Bot Token</label>
					<input id="nc-tok" name="telegramBotToken" type="password" value={data.notifyConfig.telegramBotToken} placeholder="123456:ABC-DEF..." class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
				</div>
				<div>
					<label for="nc-cid" class="block text-xs font-medium text-slate-700 dark:text-slate-300">Telegram Chat ID</label>
					<input id="nc-cid" name="telegramChatId" type="text" value={data.notifyConfig.telegramChatId} placeholder="123456789" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
				</div>
				<div>
					<label for="nc-wh" class="block text-xs font-medium text-slate-700 dark:text-slate-300">WA Webhook URL (opsional)</label>
					<input id="nc-wh" name="waWebhookUrl" type="url" value={data.notifyConfig.waWebhookUrl} placeholder="https://..." class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
				</div>
				<label class="inline-flex min-h-[36px] items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
					<input type="checkbox" name="enabled" checked={data.notifyConfig.enabled} />
					<span>Aktifkan ringkasan harian otomatis</span>
				</label>
				<div class="flex flex-wrap gap-2">
					<button type="submit" class="min-h-[42px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600">
						Simpan Konfigurasi
					</button>
					<button type="button" disabled={testBusy} onclick={() => runNotifyTest(true)} class="min-h-[42px] rounded-xl border border-slate-300 px-4 text-xs font-semibold dark:border-slate-700">
						Pratinjau Ringkasan
					</button>
					<button type="button" disabled={testBusy} onclick={() => runNotifyTest(false)} class="min-h-[42px] rounded-xl border border-emerald-400 bg-emerald-50 px-4 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
						Uji Kirim Sekarang
					</button>
				</div>
			</form>

			{#if testResult}
				<div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
					{#if testMeta}
						<p class="mb-2 font-semibold text-teal-700 dark:text-teal-300">{testMeta}</p>
					{/if}
					<pre class="whitespace-pre-wrap font-mono text-[11px]">{testResult}</pre>
				</div>
			{/if}
		</section>
	</div>

	<!-- Template Pesan WhatsApp -->
	<section class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
		<h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
			Template Pesan WhatsApp 1-Klik
		</h2>
		<p class="mt-1 text-xs text-slate-500">
			Variabel tersedia: <code class="font-mono">{'{pic}'}</code>, <code class="font-mono">{'{instansi}'}</code>, <code class="font-mono">{'{produk}'}</code>, <code class="font-mono">{'{jatuh_tempo}'}</code>, <code class="font-mono">{'{nominal}'}</code>, <code class="font-mono">{'{kode_lisensi}'}</code>, <code class="font-mono">{'{nomor_invoice}'}</code>.
		</p>

		<form method="POST" action="?/saveWaTemplates" use:enhance class="mt-4 grid gap-4 md:grid-cols-2">
			<div>
				<label for="wt-1" class="block text-xs font-medium text-slate-700 dark:text-slate-300">1. Pengingat Sebelum Jatuh Tempo</label>
				<textarea id="wt-1" name="pengingat_jatuh_tempo" rows={3} class="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950">{data.waTemplates.pengingat_jatuh_tempo}</textarea>
			</div>
			<div>
				<label for="wt-2" class="block text-xs font-medium text-slate-700 dark:text-slate-300">2. Penagihan Lewat Jatuh Tempo</label>
				<textarea id="wt-2" name="penagihan_lewat" rows={3} class="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950">{data.waTemplates.penagihan_lewat}</textarea>
			</div>
			<div>
				<label for="wt-3" class="block text-xs font-medium text-slate-700 dark:text-slate-300">3. Pengiriman Lisensi Baru / Perpanjangan</label>
				<textarea id="wt-3" name="kirim_lisensi" rows={3} class="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950">{data.waTemplates.kirim_lisensi}</textarea>
			</div>
			<div>
				<label for="wt-4" class="block text-xs font-medium text-slate-700 dark:text-slate-300">4. Konfirmasi Pembayaran Lunas</label>
				<textarea id="wt-4" name="konfirmasi_lunas" rows={3} class="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950">{data.waTemplates.konfirmasi_lunas}</textarea>
			</div>
			<div class="md:col-span-2">
				<button type="submit" class="min-h-[42px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600">
					Simpan Semua Template WA
				</button>
			</div>
		</form>
	</section>
</div>
