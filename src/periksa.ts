/**
 * bun run periksa <berkas.lic | teks lisensi>
 *
 * Memverifikasi tanda tangan dengan public key produk di produk.json lalu
 * menampilkan isinya. Tidak butuh passphrase.
 */
import { existsSync, readFileSync } from "node:fs";
import { intipPayload, periksaLisensi } from "./format";
import { ambilProduk } from "./kunci";

const masukan = Bun.argv[2];
if (!masukan) {
  console.error("Pakai: bun run periksa <berkas.lic | teks lisensi>");
  process.exit(1);
}

try {
  const teks = existsSync(masukan) ? readFileSync(masukan, "utf8") : masukan;
  const produk = String(intipPayload(teks).produk ?? "");
  const lisensi = periksaLisensi(teks, ambilProduk(produk).publicKey);
  console.log("SAH — tanda tangan cocok.\n");
  console.log(JSON.stringify(lisensi, null, 2));
} catch (error) {
  console.error(`TIDAK SAH — ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
