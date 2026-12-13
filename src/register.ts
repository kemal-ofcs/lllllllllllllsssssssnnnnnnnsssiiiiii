/**
 * Menerbitkan lisensi dan mencatatnya di `terbit/register.csv`.
 * Satu jalur untuk `buat` dan `perpanjang`, supaya keduanya menandatangani,
 * memeriksa balik, menyimpan, dan mencatat dengan cara yang sama persis.
 */
import type crypto from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { type Lisensi, periksaLisensi, tandaTangani } from "./format";
import { DIR_TERBIT } from "./kunci";

const BERKAS_REGISTER = join(DIR_TERBIT, "register.csv");
const KOLOM = [
  "id",
  "produk",
  "pemegang",
  "jenis",
  "terbit",
  "pembaruan_sampai",
  "berlaku_sampai",
  "perangkat",
  "kunci_mobile",
  "berkas",
  // Ditambahkan di AKHIR: baris lama yang lebih pendek tetap terbaca, kolom
  // barunya kosong.
  "instance_web",
  "website",
] as const;
export type BarisRegister = Record<(typeof KOLOM)[number], string>;

/** Pecah satu baris CSV, termasuk nilai berkutip yang memuat koma atau kutip ganda. */
function pecahCsv(baris: string): string[] {
  const hasil: string[] = [];
  let nilai = "";
  let dalamKutip = false;
  for (let i = 0; i < baris.length; i++) {
    const huruf = baris[i];
    if (dalamKutip) {
      if (huruf === '"' && baris[i + 1] === '"') {
        nilai += '"';
        i++;
      } else if (huruf === '"') {
        dalamKutip = false;
      } else {
        nilai += huruf;
      }
    } else if (huruf === '"') {
      dalamKutip = true;
    } else if (huruf === ",") {
      hasil.push(nilai);
      nilai = "";
    } else {
      nilai += huruf;
    }
  }
  hasil.push(nilai);
  return hasil;
}

export function bacaRegister(): BarisRegister[] {
  if (!existsSync(BERKAS_REGISTER)) return [];
  return readFileSync(BERKAS_REGISTER, "utf8")
    .split(/\r?\n/)
    .slice(1)
    .filter((baris) => baris.trim())
    .map((baris) => {
      const nilai = pecahCsv(baris);
      return Object.fromEntries(KOLOM.map((kolom, i) => [kolom, nilai[i] ?? ""])) as BarisRegister;
    });
}

/**
 * Semua nomor yang pernah terpakai, dari register DAN nama berkas `.lic`.
 * Register bisa tersunting tangan; nomor dari baris yang hilang atau rusak
 * tidak boleh terbit lagi selama berkasnya masih ada.
 */
function idTerpakai(): string[] {
  const dariBerkas = existsSync(DIR_TERBIT)
    ? readdirSync(DIR_TERBIT, { recursive: true, encoding: "utf8" })
        .filter((jalur) => jalur.endsWith(".lic"))
        .map((jalur) => basename(jalur).split("_")[0] ?? "")
    : [];
  return [...bacaRegister().map((baris) => baris.id), ...dariBerkas];
}

export function nomorBerikutnya(terpakai: string[], terbit: string): string {
  const awalan = `LIS-${terbit.slice(0, 4)}-`;
  const nomor = terpakai
    .filter((id) => id.startsWith(awalan))
    .map((id) => Number(id.slice(awalan.length)))
    .filter(Number.isFinite);
  return `${awalan}${String((nomor.length ? Math.max(...nomor) : 0) + 1).padStart(4, "0")}`;
}

export function nomorOtomatis(terbit: string): string {
  return nomorBerikutnya(idTerpakai(), terbit);
}

/** Baris register untuk satu nomor. Nomor ganda ditolak: salah pilih berarti salah klien. */
export function cariDiRegister(baris: BarisRegister[], id: string): BarisRegister {
  const cocok = baris.filter((b) => b.id === id);
  const [pertama] = cocok;
  if (!pertama) throw new Error(`Lisensi ${id} tidak ada di terbit/register.csv.`);
  if (cocok.length > 1) {
    const daftar = cocok.map((b) => `${b.produk}: ${b.pemegang}`).join("; ");
    throw new Error(
      `Nomor ${id} dipakai ${cocok.length} lisensi (${daftar}). Terbitkan lisensi baru dengan "bun run buat".`,
    );
  }
  return pertama;
}

const csv = (nilai: string) => (/[",\n]/.test(nilai) ? `"${nilai.replaceAll('"', '""')}"` : nilai);

/**
 * Tanda tangani, periksa balik dengan public key TERDAFTAR (yang ditanam di
 * aplikasi, bukan kunci yang baru dipakai), simpan `.lic`, lalu catat.
 */
export function terbitkan(
  lisensi: Lisensi,
  kunci: crypto.KeyObject,
  publicKey: string,
): { teks: string; berkas: string } {
  if (idTerpakai().includes(lisensi.id)) {
    throw new Error(`Nomor lisensi ${lisensi.id} sudah terpakai.`);
  }
  const teks = tandaTangani(lisensi, kunci);
  periksaLisensi(teks, publicKey);

  const slug =
    lisensi.pemegang
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "lisensi";
  const dirProduk = join(DIR_TERBIT, lisensi.produk);
  mkdirSync(dirProduk, { recursive: true });
  const berkas = join(dirProduk, `${lisensi.id}_${slug}.lic`);
  writeFileSync(berkas, `${teks}\n`, { encoding: "utf8", flag: "wx" });

  if (!existsSync(BERKAS_REGISTER)) writeFileSync(BERKAS_REGISTER, `${KOLOM.join(",")}\n`, "utf8");
  // Register lama punya header tanpa kolom versi Web. Barisnya tetap sah; hanya
  // judul kolomnya yang perlu menyusul supaya berkas terbaca di spreadsheet.
  const isiLama = readFileSync(BERKAS_REGISTER, "utf8");
  const akhirHeader = isiLama.search(/\r?\n/);
  if (akhirHeader >= 0 && isiLama.slice(0, akhirHeader) !== KOLOM.join(",")) {
    writeFileSync(BERKAS_REGISTER, `${KOLOM.join(",")}${isiLama.slice(akhirHeader)}`, "utf8");
  }
  const baris: BarisRegister = {
    id: lisensi.id,
    produk: lisensi.produk,
    pemegang: lisensi.pemegang,
    jenis: lisensi.jenis,
    terbit: lisensi.terbit,
    pembaruan_sampai: lisensi.pembaruan_sampai,
    berlaku_sampai: lisensi.berlaku_sampai ?? "",
    perangkat: lisensi.perangkat.join(" "),
    kunci_mobile: String(lisensi.kunci_mobile),
    berkas,
    instance_web: lisensi.instance_web ?? "",
    website: (lisensi.website ?? []).join(" "),
  };
  appendFileSync(BERKAS_REGISTER, `${KOLOM.map((kolom) => csv(baris[kolom])).join(",")}\n`, "utf8");
  return { teks, berkas };
}

export function cetakHasil(lisensi: Lisensi, teks: string, berkas: string, catatan?: string) {
  console.log(`\nLisensi ${lisensi.id} untuk "${lisensi.pemegang}" diterbitkan.`);
  if (catatan) console.log(`  ${catatan}`);
  console.log(`  Jenis             : ${lisensi.jenis}`);
  console.log(`  Pembaruan sampai  : ${lisensi.pembaruan_sampai}`);
  console.log(`  Berlaku sampai    : ${lisensi.berlaku_sampai ?? "selamanya"}`);
  console.log(
    `  Perangkat dikunci : ${lisensi.perangkat.length ? lisensi.perangkat.join(", ") : "tidak"}${lisensi.kunci_mobile ? " (HP ikut dikunci)" : ""}`,
  );
  const alamatWeb = lisensi.website?.length
    ? ` di ${lisensi.website.join(", ")}`
    : " (alamat apa pun)";
  console.log(
    `  Versi Web         : ${lisensi.instance_web ? `${lisensi.instance_web}${alamatWeb}` : "tidak"}`,
  );
  console.log(`  Berkas            : ${berkas}`);
  console.log("\nTeks lisensi (boleh ditempel langsung di aplikasi):\n");
  console.log(teks);
}
