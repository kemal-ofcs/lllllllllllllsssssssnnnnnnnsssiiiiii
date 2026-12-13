import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createDbClient } from '../db/client';
import { catatFollowUp, simpanPengaturanApp } from '../billing/followup';
import { buatTagihan } from '../billing/invoices';
import { bangunRingkasanHarian, kirimNotifikasiRingkasan } from './daily-summary';

describe('antrean tindak lanjut dan notifikasi ringkasan harian', () => {
	test('mengurutkan prioritas lewat -> H-1 -> H-3 -> H-7 -> follow-up dan mengirim via Telegram + Webhook', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'kos-notify-test-'));
		const db = await createDbClient(`file:${join(dir, 'test.db')}`);
		try {
			const now = new Date().toISOString();
			const c1 = crypto.randomUUID();
			const c2 = crypto.randomUUID();
			const c3 = crypto.randomUUID();

			await db.execute({
				sql: `INSERT INTO clients (id, name, normalized_name, category, pic_name, pic_wa, created_at, updated_at)
				      VALUES (?, 'Klien H-7', 'klien h-7', 'Sekolah', 'Ani', '6281111111111', ?, ?),
				             (?, 'Klien Lewat', 'klien lewat', 'Perusahaan', 'Budi', '6282222222222', ?, ?),
				             (?, 'Klien FollowUp', 'klien followup', 'SPPG', 'Citra', '6283333333333', ?, ?)`,
				args: [c1, now, now, c2, now, now, c3, now, now]
			});

			await buatTagihan(db, { clientId: c1, amountIdr: 500_000, dueDate: '2026-12-20' }); // H-7 dari 2026-12-13
			await buatTagihan(db, { clientId: c2, amountIdr: 900_000, dueDate: '2026-12-10' }); // Lewat
			await catatFollowUp(db, {
				clientId: c3,
				channel: 'whatsapp',
				message: 'Janji transfer tanggal 13',
				nextFollowUpAt: '2026-12-13'
			});

			const summary = await bangunRingkasanHarian(db, '2026-12-13');
			expect(summary.counts.lewat).toBe(1);
			expect(summary.counts.h7).toBe(1);
			expect(summary.counts.followup).toBe(1);
			expect(summary.items[0]!.clientName).toBe('Klien Lewat');
			expect(summary.items[1]!.clientName).toBe('Klien H-7');
			expect(summary.items[2]!.clientName).toBe('Klien FollowUp');
			expect(summary.items[0]!.waLink).toContain('https://wa.me/6282222222222');

			await simpanPengaturanApp(db, 'notify_config_v1', {
				telegramBotToken: 'bot-token-test',
				telegramChatId: '999999',
				waWebhookUrl: 'https://example.com/wa-hook',
				enabled: true
			});

			const calls: string[] = [];
			const mockFetch = (async (url: string | URL | Request) => {
				calls.push(String(url));
				return new Response(JSON.stringify({ ok: true }), { status: 200 });
			}) as typeof fetch;

			const res = await kirimNotifikasiRingkasan(db, {
				todayWib: '2026-12-13',
				fetchImpl: mockFetch
			});
			expect(res.telegramSent).toBe(true);
			expect(res.webhookSent).toBe(true);
			expect(calls).toHaveLength(2);
		} finally {
			db.close();
			try {
				rmSync(dir, { recursive: true, force: true });
			} catch {}
		}
	});
});
