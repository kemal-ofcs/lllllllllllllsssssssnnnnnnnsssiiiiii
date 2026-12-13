/**
 * Penyimpanan kunci per produk.
 *
 * - `produk.json`  : daftar produk beserta PUBLIC key (boleh dibagikan, ditanam di aplikasi).
 * - `kunci/<produk>.pem` : PRIVATE key, PKCS#8 terenkripsi AES-256 dengan passphrase.
 *
 * Kehilangan private key = tidak bisa lagi menerbitkan lisensi untuk aplikasi
 * yang sudah beredar. Bocor = siapa pun bisa menerbitkan lisensi sah.
 */
import crypto from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { POLA_PRODUK, publicKeyHex } from "./format";

export const AKAR = join(import.meta.dir, "..");
const BERKAS_PRODUK = join(AKAR, "produk.json");
export const DIR_KUNCI = join(AKAR, "kunci");
export const DIR_TERBIT = join(AKAR, "terbit");
export const MIN_PASSPHRASE = 12;

export type DataProduk = { nama: string; publicKey: string; dibuat: string };
type DaftarProduk = Record<string, DataProduk>;

export function bacaDaftarProduk(): DaftarProduk {
  if (!existsSync(BERKAS_PRODUK)) return {};
  return JSON.parse(readFileSync(BERKAS_PRODUK, "utf8")) as DaftarProduk;
}

export function simpanDaftarProduk(daftar: DaftarProduk) {
  writeFileSync(BERKAS_PRODUK, `${JSON.stringify(daftar, null, 2)}\n`, "utf8");
}

export function ambilProduk(produk: string): DataProduk {
  if (!POLA_PRODUK.test(produk)) throw new Error(`Kode produk tidak sah: ${produk}`);
  const data = bacaDaftarProduk()[produk];
  if (!data) {
    throw new Error(`Produk "${produk}" belum terdaftar. Jalankan: bun run keygen ${produk}`);
  }
  return data;
}

export function jalurKunci(produk: string) {
  return join(DIR_KUNCI, `${produk}.pem`);
}

export function tulisKunciPrivat(produk: string, kunci: crypto.KeyObject, passphrase: string) {
  mkdirSync(DIR_KUNCI, { recursive: true });
  const pem = kunci.export({
    format: "pem",
    type: "pkcs8",
    cipher: "aes-256-cbc",
    passphrase,
  }) as string;
  // `wx` menolak menimpa berkas yang sudah ada: kunci lama yang tertimpa
  // tidak bisa dipulihkan dan membuat seluruh lisensi yang beredar yatim.
  writeFileSync(jalurKunci(produk), pem, { encoding: "utf8", flag: "wx" });
}

export function bukaKunciPrivat(produk: string, passphrase: string): crypto.KeyObject {
  const jalur = jalurKunci(produk);
  if (!existsSync(jalur)) throw new Error(`Private key tidak ditemukan: ${jalur}`);
  let kunci: crypto.KeyObject;
  try {
    kunci = crypto.createPrivateKey({
      key: readFileSync(jalur, "utf8"),
      format: "pem",
      passphrase,
    });
  } catch {
    throw new Error("Passphrase salah, atau berkas private key rusak.");
  }
  const terdaftar = ambilProduk(produk).publicKey;
  if (publicKeyHex(kunci) !== terdaftar) {
    throw new Error(
      `Private key di ${jalur} tidak cocok dengan public key produk "${produk}" di produk.json.`,
    );
  }
  return kunci;
}

/** Baca passphrase tanpa menampilkannya. `LISENSI_PASSPHRASE` untuk pemakaian non-interaktif. */
export async function bacaRahasia(label: string): Promise<string> {
  const dariEnv = process.env.LISENSI_PASSPHRASE;
  if (dariEnv) return dariEnv;
  if (!process.stdin.isTTY) {
    throw new Error("Terminal tidak interaktif. Isi LISENSI_PASSPHRASE untuk memberi passphrase.");
  }
  process.stdout.write(label);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve, reject) => {
    let nilai = "";
    const selesai = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off("data", terima);
      process.stdout.write("\n");
    };
    const terima = (potongan: Buffer) => {
      for (const huruf of potongan.toString("utf8")) {
        if (huruf === "\r" || huruf === "\n") {
          selesai();
          resolve(nilai);
          return;
        }
        if (huruf === "\u0003") {
          selesai();
          reject(new Error("Dibatalkan."));
          return;
        }
        if (huruf === "\u007f" || huruf === "\b") {
          nilai = nilai.slice(0, -1);
          continue;
        }
        nilai += huruf;
      }
    };
    process.stdin.on("data", terima);
  });
}
