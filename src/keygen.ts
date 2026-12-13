/**
 * bun run keygen <produk> [--nama "Nama Aplikasi"]
 *
 * Membuat pasangan kunci Ed25519 untuk SATU produk. Jalankan sekali per
 * aplikasi, lalu tanam public key yang dicetak ke kode aplikasinya.
 */
import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { jalankan } from "./cli";
import { hariIniWib, POLA_PRODUK, publicKeyHex } from "./format";
import {
  bacaDaftarProduk,
  bacaRahasia,
  jalurKunci,
  MIN_PASSPHRASE,
  simpanDaftarProduk,
  tulisKunciPrivat,
} from "./kunci";

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  options: { nama: { type: "string" } },
  allowPositionals: true,
});

jalankan(async () => {
  const produk = positionals[0];
  if (!produk || !POLA_PRODUK.test(produk)) {
    console.error('Pakai: bun run keygen <produk> [--nama "Nama Aplikasi"]');
    console.error("Kode produk: huruf kecil/angka/strip, 2-40 karakter. Contoh: kos-absensi");
    process.exit(1);
  }

  const daftar = bacaDaftarProduk();
  if (daftar[produk] || existsSync(jalurKunci(produk))) {
    console.error(`Produk "${produk}" sudah punya kunci. Membuat ulang akan membuat seluruh`);
    console.error("lisensi yang sudah beredar tidak bisa diverifikasi lagi. Dibatalkan.");
    process.exit(1);
  }

  const passphrase = await bacaRahasia(`Passphrase baru (min ${MIN_PASSPHRASE} karakter): `);
  if (passphrase.length < MIN_PASSPHRASE) {
    console.error(`Passphrase terlalu pendek (min ${MIN_PASSPHRASE} karakter).`);
    process.exit(1);
  }
  if (!process.env.LISENSI_PASSPHRASE) {
    const ulang = await bacaRahasia("Ulangi passphrase: ");
    if (ulang !== passphrase) {
      console.error("Passphrase tidak sama. Dibatalkan.");
      process.exit(1);
    }
  }

  const { privateKey } = crypto.generateKeyPairSync("ed25519");
  tulisKunciPrivat(produk, privateKey, passphrase);
  const publik = publicKeyHex(privateKey);
  daftar[produk] = { nama: values.nama ?? produk, publicKey: publik, dibuat: hariIniWib() };
  simpanDaftarProduk(daftar);

  console.log(`\nKunci produk "${produk}" dibuat.`);
  console.log(`  Private key : ${jalurKunci(produk)}`);
  console.log(`  Public key  : ${publik}`);
  console.log("\nLangkah berikutnya:");
  console.log("  1. Tanam PUBLIC key di atas ke kode aplikasi (aman dibagikan).");
  console.log("  2. Cadangkan folder kunci/ dan passphrase-nya di DUA tempat offline.");
  console.log("  3. Jangan pernah memasukkan folder kunci/ ke git atau cloud publik.");
});
