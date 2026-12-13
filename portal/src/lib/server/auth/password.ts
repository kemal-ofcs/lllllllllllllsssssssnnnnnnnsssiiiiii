import crypto from 'node:crypto';

export const MIN_PASSWORD_LENGTH = 10;

export function hashPassword(password: string): string {
	if (password.length < MIN_PASSWORD_LENGTH) {
		throw new Error(`Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`);
	}
	const salt = crypto.randomBytes(16);
	const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
	return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
	const parts = storedHash.split('$');
	if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
	const [, saltHex, hashHex] = parts as [string, string, string];
	try {
		const salt = Buffer.from(saltHex, 'hex');
		const expected = Buffer.from(hashHex, 'hex');
		if (salt.length === 0 || expected.length === 0) return false;
		const actual = crypto.scryptSync(password, salt, expected.length, {
			N: 16384,
			r: 8,
			p: 1
		});
		return crypto.timingSafeEqual(actual, expected);
	} catch {
		return false;
	}
}
