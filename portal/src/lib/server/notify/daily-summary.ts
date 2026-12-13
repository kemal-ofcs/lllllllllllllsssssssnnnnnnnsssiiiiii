import type { Client } from '@libsql/client';
import { catatAudit } from '../auth/audit';
import {
	ambilAntreanTindakLanjut,
	ambilPengaturanApp,
	type FollowUpQueueItem
} from '../billing/followup';
import { hariIniWib } from '../license/format';

export type DailySummaryData = {
	date: string;
	totalItems: number;
	counts: {
		lewat: number;
		h1: number;
		h3: number;
		h7: number;
		h14: number;
		followup: number;
		anomalies: number;
	};
	items: FollowUpQueueItem[];
	anomalies: Array<{ clientName: string; productCode: string; reason: string | null }>;
	textMessage: string;
};

export async function bangunRingkasanHarian(
	db: Client,
	today = hariIniWib()
): Promise<DailySummaryData> {
	const items = await ambilAntreanTindakLanjut(db, today);
	const anomalyRes = await db.execute(
		`SELECT c.name AS client_name, s.product_code, s.anomaly_reason
		 FROM client_subscriptions s
		 JOIN clients c ON c.id = s.client_id
		 WHERE s.anomaly_flag = 1`
	);

	const anomalies = anomalyRes.rows.map((r) => ({
		clientName: String(r.client_name),
		productCode: String(r.product_code),
		reason: r.anomaly_reason ? String(r.anomaly_reason) : null
	}));

	const counts = {
		lewat: items.filter((i) => i.bucket === 'lewat').length,
		h1: items.filter((i) => i.bucket === 'h1').length,
		h3: items.filter((i) => i.bucket === 'h3').length,
		h7: items.filter((i) => i.bucket === 'h7').length,
		h14: items.filter((i) => i.bucket === 'h14').length,
		followup: items.filter((i) => i.bucket === 'followup_hari_ini').length,
		anomalies: anomalies.length
	};

	const lines: string[] = [
		`[Portal Lisensi KOS] Ringkasan Harian (${today})`,
		`Lewat Jatuh Tempo: ${counts.lewat} | H-1/Hari Ini: ${counts.h1} | H-3: ${counts.h3} | H-7: ${counts.h7} | Follow-Up: ${counts.followup} | Anomali: ${counts.anomalies}`
	];

	if (items.length === 0 && anomalies.length === 0) {
		lines.push('Tidak ada tagihan mendesak, jadwal follow-up, atau anomali hari ini.');
	} else {
		if (items.length > 0) {
			lines.push('', 'Daftar Prioritas:');
			for (const item of items.slice(0, 15)) {
				lines.push(`- [${item.bucketLabel}] ${item.clientName}: ${item.summary}`);
			}
			if (items.length > 15) {
				lines.push(`...dan ${items.length - 15} item lainnya di portal.`);
			}
		}
		if (anomalies.length > 0) {
			lines.push('', 'Peringatan Anomali:');
			for (const a of anomalies.slice(0, 5)) {
				lines.push(`- ${a.clientName} (${a.productCode}): ${a.reason || 'Terdeteksi anomali'}`);
			}
		}
	}

	return {
		date: today,
		totalItems: items.length,
		counts,
		items,
		anomalies,
		textMessage: lines.join('\n')
	};
}

export async function kirimNotifikasiRingkasan(
	db: Client,
	opts?: {
		todayWib?: string;
		dryRun?: boolean;
		fetchImpl?: typeof fetch;
		userId?: string | null;
		ipAddress?: string | null;
	}
): Promise<{
	summary: DailySummaryData;
	telegramSent: boolean;
	webhookSent: boolean;
	errors: string[];
}> {
	const summary = await bangunRingkasanHarian(db, opts?.todayWib);
	if (opts?.dryRun) {
		return { summary, telegramSent: false, webhookSent: false, errors: [] };
	}

	const { notifyConfig } = await ambilPengaturanApp(db);
	const botToken = (notifyConfig.telegramBotToken || process.env.TELEGRAM_BOT_TOKEN || '').trim();
	const chatId = (notifyConfig.telegramChatId || process.env.TELEGRAM_CHAT_ID || '').trim();
	const webhookUrl = (notifyConfig.waWebhookUrl || process.env.WA_WEBHOOK_URL || '').trim();
	const fetcher = opts?.fetchImpl ?? fetch;

	let telegramSent = false;
	let webhookSent = false;
	const errors: string[] = [];

	if (botToken && chatId) {
		try {
			const res = await fetcher(`https://api.telegram.org/bot${botToken}/sendMessage`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					chat_id: chatId,
					text: summary.textMessage
				})
			});
			if (res.ok) {
				telegramSent = true;
			} else {
				errors.push(`Telegram HTTP ${res.status}`);
			}
		} catch (err) {
			errors.push(`Telegram error: ${err instanceof Error ? err.message : 'unknown'}`);
		}
	}

	if (webhookUrl) {
		try {
			const res = await fetcher(webhookUrl, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					event: 'daily_summary',
					date: summary.date,
					counts: summary.counts,
					message: summary.textMessage
				})
			});
			if (res.ok) {
				webhookSent = true;
			} else {
				errors.push(`Webhook HTTP ${res.status}`);
			}
		} catch (err) {
			errors.push(`Webhook error: ${err instanceof Error ? err.message : 'unknown'}`);
		}
	}

	await catatAudit(db, {
		userId: opts?.userId ?? null,
		action: 'daily_summary_sent',
		targetType: 'system',
		targetId: summary.date,
		detail: {
			totalItems: summary.totalItems,
			telegramSent,
			webhookSent,
			errors
		},
		ipAddress: opts?.ipAddress ?? null
	});

	return { summary, telegramSent, webhookSent, errors };
}
