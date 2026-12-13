import type { Client } from '@libsql/client';

const SCHEMA_STATEMENTS = [
	`PRAGMA foreign_keys = ON`,
	`CREATE TABLE IF NOT EXISTS users (
		id TEXT PRIMARY KEY,
		email TEXT UNIQUE NOT NULL,
		name TEXT NOT NULL,
		password_hash TEXT NOT NULL,
		role TEXT NOT NULL DEFAULT 'owner',
		totp_enabled INTEGER NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS sessions (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		token_hash TEXT UNIQUE NOT NULL,
		status TEXT NOT NULL,
		ip_address TEXT,
		user_agent TEXT,
		expires_at TEXT NOT NULL,
		created_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS totp_secrets (
		user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
		encrypted_secret TEXT NOT NULL,
		iv TEXT NOT NULL,
		tag TEXT NOT NULL,
		verified_at TEXT,
		created_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS login_rate_limits (
		key TEXT PRIMARY KEY,
		attempts INTEGER NOT NULL DEFAULT 0,
		first_attempt_at TEXT NOT NULL,
		blocked_until TEXT
	)`,
	`CREATE TABLE IF NOT EXISTS audit_logs (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id TEXT,
		action TEXT NOT NULL,
		target_type TEXT,
		target_id TEXT,
		detail TEXT,
		ip_address TEXT,
		created_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS app_settings (
		key TEXT PRIMARY KEY,
		value TEXT NOT NULL,
		updated_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS products (
		code TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		public_key_hex TEXT NOT NULL,
		encrypted_private_key TEXT,
		key_salt TEXT,
		key_iv TEXT,
		key_tag TEXT,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS license_sequences (
		year INTEGER PRIMARY KEY,
		last_number INTEGER NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS clients (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		normalized_name TEXT UNIQUE NOT NULL,
		category TEXT NOT NULL DEFAULT 'Lainnya',
		city TEXT,
		province TEXT,
		address TEXT,
		pic_name TEXT,
		pic_wa TEXT,
		email TEXT,
		notes TEXT,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS client_subscriptions (
		id TEXT PRIMARY KEY,
		client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
		product_code TEXT NOT NULL REFERENCES products(code) ON DELETE RESTRICT,
		status TEXT NOT NULL DEFAULT 'aktif',
		active_license_uid TEXT,
		directive_action TEXT NOT NULL DEFAULT 'ok',
		directive_seq INTEGER NOT NULL DEFAULT 0,
		signed_directive TEXT,
		last_heartbeat_at TEXT,
		last_app_version TEXT,
		last_build_date TEXT,
		last_runtime TEXT,
		last_host TEXT,
		anomaly_flag INTEGER NOT NULL DEFAULT 0,
		anomaly_reason TEXT,
		next_follow_up_at TEXT,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL,
		UNIQUE(client_id, product_code)
	)`,
	`CREATE TABLE IF NOT EXISTS client_devices (
		id TEXT PRIMARY KEY,
		client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
		device_code TEXT NOT NULL,
		device_type TEXT NOT NULL,
		human_label TEXT,
		detected_name TEXT,
		status TEXT NOT NULL DEFAULT 'aktif',
		last_seen_at TEXT,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL,
		UNIQUE(client_id, device_code)
	)`,
	`CREATE TABLE IF NOT EXISTS client_websites (
		id TEXT PRIMARY KEY,
		client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
		domain TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'aktif',
		created_at TEXT NOT NULL,
		UNIQUE(client_id, domain)
	)`,
	`CREATE TABLE IF NOT EXISTS licenses (
		uid TEXT PRIMARY KEY,
		license_code TEXT NOT NULL,
		product_code TEXT NOT NULL REFERENCES products(code) ON DELETE RESTRICT,
		client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
		subscription_id TEXT REFERENCES client_subscriptions(id) ON DELETE SET NULL,
		holder_name TEXT NOT NULL,
		license_type TEXT NOT NULL,
		issued_date TEXT NOT NULL,
		updates_until TEXT NOT NULL,
		expires_at TEXT,
		devices_json TEXT NOT NULL,
		kunci_mobile INTEGER NOT NULL DEFAULT 0,
		instance_web TEXT,
		websites_json TEXT NOT NULL,
		license_text TEXT NOT NULL,
		license_hash TEXT UNIQUE NOT NULL,
		parent_license_uid TEXT REFERENCES licenses(uid) ON DELETE SET NULL,
		invoice_id TEXT,
		is_legacy_duplicate INTEGER NOT NULL DEFAULT 0,
		legacy_file_path TEXT,
		created_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS license_presets (
		id TEXT PRIMARY KEY,
		product_code TEXT REFERENCES products(code) ON DELETE CASCADE,
		name TEXT NOT NULL,
		license_type TEXT NOT NULL,
		duration_days INTEGER,
		updates_days INTEGER NOT NULL DEFAULT 365,
		default_price_idr INTEGER NOT NULL DEFAULT 0,
		kunci_mobile INTEGER NOT NULL DEFAULT 0,
		sort_order INTEGER NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS invoices (
		id TEXT PRIMARY KEY,
		invoice_number TEXT UNIQUE NOT NULL,
		client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
		subscription_id TEXT REFERENCES client_subscriptions(id) ON DELETE SET NULL,
		amount_idr INTEGER NOT NULL,
		paid_idr INTEGER NOT NULL DEFAULT 0,
		status TEXT NOT NULL DEFAULT 'belum_bayar',
		due_date TEXT NOT NULL,
		notes TEXT,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS payments (
		id TEXT PRIMARY KEY,
		invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
		amount_idr INTEGER NOT NULL,
		method TEXT NOT NULL,
		paid_at TEXT NOT NULL,
		proof_url TEXT,
		notes TEXT,
		created_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS follow_up_logs (
		id TEXT PRIMARY KEY,
		client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
		subscription_id TEXT REFERENCES client_subscriptions(id) ON DELETE SET NULL,
		channel TEXT NOT NULL,
		template_key TEXT,
		message TEXT NOT NULL,
		promised_pay_date TEXT,
		next_follow_up_at TEXT,
		created_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS heartbeats (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		license_code TEXT NOT NULL,
		product_code TEXT NOT NULL,
		license_hash TEXT,
		runtime TEXT NOT NULL,
		device_code TEXT NOT NULL,
		device_name TEXT,
		website_host TEXT,
		build_date TEXT,
		app_version TEXT,
		license_state TEXT,
		client_ip TEXT,
		server_date TEXT NOT NULL,
		received_at TEXT NOT NULL
	)`,
	`CREATE UNIQUE INDEX IF NOT EXISTS idx_licenses_code_unique ON licenses(license_code) WHERE is_legacy_duplicate = 0`,
	`CREATE INDEX IF NOT EXISTS idx_licenses_client ON licenses(client_id)`,
	`CREATE INDEX IF NOT EXISTS idx_licenses_product ON licenses(product_code)`,
	`CREATE INDEX IF NOT EXISTS idx_licenses_code ON licenses(license_code)`,
	`CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON client_subscriptions(status)`,
	`CREATE INDEX IF NOT EXISTS idx_invoices_status_due ON invoices(status, due_date)`,
	`CREATE INDEX IF NOT EXISTS idx_heartbeats_code_time ON heartbeats(license_code, received_at)`,
	`CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)`,
	`CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash)`
];

export async function ensureSchema(db: Client): Promise<void> {
	try {
		await db.batch(
			SCHEMA_STATEMENTS.map((sql) => ({ sql, args: [] })),
			'write'
		);
	} catch {
		for (const sql of SCHEMA_STATEMENTS) {
			await db.execute(sql);
		}
	}
}
