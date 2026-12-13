import { createClient, type Client } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { ensureSchema } from './schema';

const schemaReadyMap = new WeakMap<Client, Promise<void>>();
let singletonClient: Client | null = null;
let singletonUrl: string | null = null;

/**
 * Menormalkan URL `@libsql/client` untuk path lokal Windows/POSIX dan memastikan
 * direktori induk berkas SQLite sudah ada sebelum koneksi dibuka.
 */
export function normalizeLibsqlUrl(rawUrl: string): string {
	const trimmed = rawUrl.trim();
	if (!trimmed.startsWith('file:')) return trimmed;

	const rest = trimmed.slice('file:'.length);
	if (rest === ':memory:') return trimmed;

	let fsPath: string;
	if (rest.startsWith('///')) {
		const withoutSlashes = rest.slice(3);
		// Windows: file:///C:/... -> C:/...
		fsPath = /^[A-Za-z]:\//.test(withoutSlashes) ? withoutSlashes : `/${withoutSlashes}`;
	} else if (rest.startsWith('//')) {
		fsPath = rest.slice(2);
	} else {
		fsPath = isAbsolute(rest) ? rest : resolve(process.cwd(), rest);
	}

	mkdirSync(dirname(fsPath), { recursive: true });
	const normalized = fsPath.replace(/\\/g, '/');
	return /^[A-Za-z]:\//.test(normalized) ? `file:///${normalized}` : `file://${normalized}`;
}

export async function createDbClient(url: string, authToken?: string): Promise<Client> {
	const normalized = normalizeLibsqlUrl(url);
	const client = createClient({
		url: normalized,
		authToken: authToken?.trim() || undefined
	});
	await ensureSchemaOnce(client);
	return client;
}

export async function ensureSchemaOnce(client: Client): Promise<void> {
	let promise = schemaReadyMap.get(client);
	if (!promise) {
		promise = ensureSchema(client);
		schemaReadyMap.set(client, promise);
	}
	await promise;
}

export async function getDb(): Promise<Client> {
	const url = process.env.TURSO_DATABASE_URL?.trim() || 'file:data/local.db';
	const authToken = process.env.TURSO_AUTH_TOKEN?.trim() || undefined;
	const normalized = normalizeLibsqlUrl(url);

	if (!singletonClient || singletonUrl !== normalized) {
		singletonClient = createClient({
			url: normalized,
			authToken
		});
		singletonUrl = normalized;
	}
	await ensureSchemaOnce(singletonClient);
	return singletonClient;
}
