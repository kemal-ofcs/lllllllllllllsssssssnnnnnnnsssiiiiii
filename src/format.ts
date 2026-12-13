/**
 * Format lisensi `LIS1` — satu-satunya definisi di sisi penerbit.
 *
 * Bentuk teks: `LIS1.<payload base64url>.<tanda tangan base64url>`, tanpa
 * padding. Tanda tangan Ed25519 dihitung atas BYTE `LIS1.<payload base64url>`
 * persis seperti tertulis, sehingga pemeriksa tidak perlu menyusun ulang JSON
 * dan urutan kunci tidak pernah memengaruhi keabsahan.
 *
 * Pemeriksanya di aplikasi (Rust, mis. `desktop/license.rs` Manajemen Sekolah) wajib
 * menerapkan aturan validasi yang SAMA dengan `validasiLisensi` di bawah, dan
 * keduanya diuji dengan vektor yang sama (`test/format.test.ts`).
 */
import crypto from "node:crypto";

export const PREFIX = "LIS1";
export const JENIS = ["beli_putus", "sewa"] as const;
export type Jenis = (typeof JENIS)[number];

export type Lisensi = {
  v: 1;
  produk: string;
  id: string;
  pemegang: string;
  jenis: Jenis;
  terbit: string;
  pembaruan_sampai: string;
  berlaku_sampai: string | null;
  perangkat: string[];
  kunci_mobile: boolean;
  /**
   * Kode instance server Web yang dicakup lisensi ini (awalan `S`). Tanpa
   * kolom ini lisensi tidak berlaku untuk versi Web. Kolomnya opsional dan
   * hanya ditulis bila diisi, supaya lisensi lama dan vektor lama tetap sama
   * byte demi byte.
   */
  instance_web?: string;
  /** Alamat (FQDN) tempat versi Web boleh dilayani. Kosong = alamat apa pun. */
  website?: string[];
};

const KUNCI_LISENSI = [
  "v",
  "produk",
  "id",
  "pemegang",
  "jenis",
  "terbit",
  "pembaruan_sampai",
  "berlaku_sampai",
  "perangkat",
  "kunci_mobile",
  "instance_web",
  "website",
] as const;

export const POLA_PRODUK = /^[a-z0-9][a-z0-9-]{1,39}$/;
const POLA_ID = /^[A-Za-z0-9-]{1,40}$/;
export const POLA_KODE_PERANGKAT = /^[WLAM]-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
export const POLA_KODE_INSTANCE = /^S-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
const MAKS_PERANGKAT = 200;
const MAKS_WEBSITE = 10;
const MAKS_PEMEGANG = 120;

/** PKCS#8 DER untuk kunci Ed25519 = awalan tetap ini + seed 32 byte. */
const AWALAN_PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex");

export function tanggalSah(nilai: unknown): nilai is string {
  if (typeof nilai !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(nilai)) return false;
  const [tahun, bulan, hari] = nilai.split("-").map(Number) as [number, number, number];
  if (bulan < 1 || bulan > 12 || hari < 1) return false;
  const kabisat = (tahun % 4 === 0 && tahun % 100 !== 0) || tahun % 400 === 0;
  const hariPerBulan = [31, kabisat ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return hari <= (hariPerBulan[bulan - 1] ?? 0);
}

export function normalisasiKodePerangkat(kode: string): string {
  return kode.trim().toUpperCase();
}

/**
 * Nama domain lengkap, huruf kecil, tanpa skema, port, atau wildcard.
 *
 * Alamat IP SENGAJA ditolak (label terakhir wajib memuat huruf): IP jaringan
 * lokal tidak unik, hampir setiap sekolah punya `192.168.1.10`, sehingga
 * lisensi yang "dikunci" ke IP sebenarnya tidak terkunci ke apa pun. Pemasangan
 * jaringan lokal dikunci lewat `instance_web` saja.
 *
 * Ditulis tanpa regex gabungan supaya pemeriksa Rust bisa menirunya baris demi
 * baris (`is_website_host` di `license.rs`).
 */
export function alamatWebsiteSah(nilai: unknown): nilai is string {
  if (typeof nilai !== "string" || nilai.length < 4 || nilai.length > 253) return false;
  const label = nilai.split(".");
  if (label.length < 2) return false;
  for (const bagian of label) {
    if (bagian.length < 1 || bagian.length > 63) return false;
    if (!/^[a-z0-9-]+$/.test(bagian)) return false;
    if (bagian.startsWith("-") || bagian.endsWith("-")) return false;
  }
  return /[a-z]/.test(label[label.length - 1] ?? "");
}

/** Lempar Error berbahasa Indonesia bila isi lisensi melanggar aturan format. */
export function validasiLisensi(nilai: unknown): Lisensi {
  if (typeof nilai !== "object" || nilai === null || Array.isArray(nilai)) {
    throw new Error("Isi lisensi harus berupa objek JSON.");
  }
  const objek = nilai as Record<string, unknown>;
  for (const kunci of Object.keys(objek)) {
    if (!(KUNCI_LISENSI as readonly string[]).includes(kunci)) {
      throw new Error(`Kolom lisensi tidak dikenal: ${kunci}.`);
    }
  }
  if (objek.v !== 1) throw new Error("Versi lisensi tidak didukung.");
  if (typeof objek.produk !== "string" || !POLA_PRODUK.test(objek.produk)) {
    throw new Error("Kode produk tidak sah.");
  }
  if (typeof objek.id !== "string" || !POLA_ID.test(objek.id)) {
    throw new Error("ID lisensi tidak sah.");
  }
  const pemegang = objek.pemegang;
  if (
    typeof pemegang !== "string" ||
    pemegang.trim() !== pemegang ||
    pemegang.length === 0 ||
    [...pemegang].length > MAKS_PEMEGANG ||
    // biome-ignore lint/suspicious/noControlCharactersInRegex: justru itu yang ditolak
    /[\u0000-\u001f\u007f]/.test(pemegang)
  ) {
    throw new Error("Nama pemegang lisensi tidak sah.");
  }
  if (typeof objek.jenis !== "string" || !(JENIS as readonly string[]).includes(objek.jenis)) {
    throw new Error("Jenis lisensi tidak dikenal.");
  }
  if (!tanggalSah(objek.terbit)) throw new Error("Tanggal terbit tidak sah.");
  if (!tanggalSah(objek.pembaruan_sampai)) throw new Error("Tanggal pembaruan_sampai tidak sah.");
  if (objek.pembaruan_sampai < objek.terbit) {
    throw new Error("pembaruan_sampai tidak boleh sebelum tanggal terbit.");
  }
  if (objek.jenis === "beli_putus") {
    if (objek.berlaku_sampai !== null) {
      throw new Error("Lisensi beli_putus tidak punya berlaku_sampai.");
    }
  } else {
    if (!tanggalSah(objek.berlaku_sampai)) {
      throw new Error("Lisensi sewa wajib punya berlaku_sampai.");
    }
    if (objek.berlaku_sampai < objek.terbit) {
      throw new Error("berlaku_sampai tidak boleh sebelum tanggal terbit.");
    }
  }
  if (!Array.isArray(objek.perangkat) || objek.perangkat.length > MAKS_PERANGKAT) {
    throw new Error(`Daftar perangkat harus berupa array berisi maksimal ${MAKS_PERANGKAT} kode.`);
  }
  const terlihat = new Set<string>();
  for (const kode of objek.perangkat) {
    if (typeof kode !== "string" || !POLA_KODE_PERANGKAT.test(kode)) {
      throw new Error(`Kode perangkat tidak sah: ${String(kode)}.`);
    }
    if (terlihat.has(kode)) throw new Error(`Kode perangkat ganda: ${kode}.`);
    terlihat.add(kode);
  }
  if (typeof objek.kunci_mobile !== "boolean") {
    throw new Error("kunci_mobile harus true atau false.");
  }
  if (
    "instance_web" in objek &&
    (typeof objek.instance_web !== "string" || !POLA_KODE_INSTANCE.test(objek.instance_web))
  ) {
    throw new Error("Kode instance Web tidak sah.");
  }
  if ("website" in objek) {
    if (!("instance_web" in objek)) {
      throw new Error("website hanya berlaku bersama instance_web.");
    }
    if (
      !Array.isArray(objek.website) ||
      objek.website.length < 1 ||
      objek.website.length > MAKS_WEBSITE
    ) {
      throw new Error(`Daftar website harus berupa array berisi 1-${MAKS_WEBSITE} alamat.`);
    }
    const alamatTerlihat = new Set<string>();
    for (const alamat of objek.website) {
      if (!alamatWebsiteSah(alamat)) {
        throw new Error(`Alamat website tidak sah: ${String(alamat)}.`);
      }
      if (alamatTerlihat.has(alamat)) throw new Error(`Alamat website ganda: ${alamat}.`);
      alamatTerlihat.add(alamat);
    }
  }
  return objek as unknown as Lisensi;
}

/** Susun objek dengan urutan kunci tetap supaya teks lisensi mudah dibandingkan. */
function urutkan(lisensi: Lisensi): Lisensi {
  return {
    v: lisensi.v,
    produk: lisensi.produk,
    id: lisensi.id,
    pemegang: lisensi.pemegang,
    jenis: lisensi.jenis,
    terbit: lisensi.terbit,
    pembaruan_sampai: lisensi.pembaruan_sampai,
    berlaku_sampai: lisensi.berlaku_sampai,
    perangkat: lisensi.perangkat,
    kunci_mobile: lisensi.kunci_mobile,
    // Hanya ditulis bila diisi: lisensi tanpa versi Web tetap identik dengan
    // format lama, byte demi byte.
    ...(lisensi.instance_web === undefined ? {} : { instance_web: lisensi.instance_web }),
    ...(lisensi.website === undefined ? {} : { website: lisensi.website }),
  };
}

export function tandaTangani(lisensi: Lisensi, kunciPrivat: crypto.KeyObject): string {
  const sah = validasiLisensi(urutkan(lisensi));
  const payload = Buffer.from(JSON.stringify(sah), "utf8").toString("base64url");
  const masukan = `${PREFIX}.${payload}`;
  const tandaTangan = crypto.sign(null, Buffer.from(masukan, "utf8"), kunciPrivat);
  return `${masukan}.${tandaTangan.toString("base64url")}`;
}

/**
 * Buang SEMUA spasi, tab, dan baris baru. Teks lisensi yang disalin dari
 * terminal atau WhatsApp sering terpotong di tengah; base64url sendiri tidak
 * pernah memuat spasi, jadi membuangnya tidak mungkin mengubah lisensi yang sah.
 * Cermin `compact_license_text` di pemeriksa aplikasi.
 */
export function rapikanTeks(teks: string): string {
  return teks.replace(/\s+/g, "");
}

/** Baca payload TANPA memeriksa tanda tangan — hanya untuk mencari kode produknya. */
export function intipPayload(teks: string): Record<string, unknown> {
  const bagian = rapikanTeks(teks).split(".");
  if (bagian.length !== 3 || bagian[0] !== PREFIX) {
    throw new Error("Teks bukan lisensi LIS1.");
  }
  return JSON.parse(Buffer.from(bagian[1] ?? "", "base64url").toString("utf8"));
}

export function periksaLisensi(teks: string, publicKeyHex: string): Lisensi {
  const bagian = rapikanTeks(teks).split(".");
  if (bagian.length !== 3 || bagian[0] !== PREFIX) {
    throw new Error("Teks bukan lisensi LIS1.");
  }
  const [awalan, payload, tandaTangan] = bagian as [string, string, string];
  const kunciPublik = kunciPublikDariHex(publicKeyHex);
  const sah = crypto.verify(
    null,
    Buffer.from(`${awalan}.${payload}`, "utf8"),
    kunciPublik,
    Buffer.from(tandaTangan, "base64url"),
  );
  if (!sah) throw new Error("Tanda tangan lisensi tidak cocok.");
  return validasiLisensi(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
}

export function kunciPrivatDariSeed(seed: Buffer): crypto.KeyObject {
  if (seed.length !== 32) throw new Error("Seed Ed25519 harus 32 byte.");
  return crypto.createPrivateKey({
    key: Buffer.concat([AWALAN_PKCS8_ED25519, seed]),
    format: "der",
    type: "pkcs8",
  });
}

export function publicKeyHex(kunci: crypto.KeyObject): string {
  const publik = kunci.type === "private" ? crypto.createPublicKey(kunci) : kunci;
  return publik.export({ format: "der", type: "spki" }).subarray(-32).toString("hex");
}

/** SPKI DER Ed25519 = awalan tetap 12 byte + kunci publik mentah 32 byte. */
export function kunciPublikDariHex(hex: string): crypto.KeyObject {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error("Public key harus 64 karakter hex.");
  return crypto.createPublicKey({
    key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(hex, "hex")]),
    format: "der",
    type: "spki",
  });
}

export function hariIniWib(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

/**
 * Tanggal terakhir masa sewa N hari, dengan hari terbit IKUT dihitung:
 * sewa 30 hari yang terbit 24 September berlaku sampai 23 Oktober, sehingga
 * aplikasi menampilkan "Sisa sewa: 30 hari" pada hari pertama.
 */
export function akhirSewa(terbit: string, hari: number): string {
  if (!Number.isInteger(hari) || hari < 1 || hari > 3650) {
    throw new Error("Jumlah hari sewa harus bilangan bulat 1-3650.");
  }
  return tambahHari(terbit, hari - 1);
}

/** Geser tanggal YYYY-MM-DD sebanyak N hari (boleh negatif). */
export function tambahHari(tanggal: string, hari: number): string {
  const [y, m, d] = tanggal.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + hari)).toISOString().slice(0, 10);
}

const lebihAkhir = (a: string, b: string) => (a > b ? a : b);

export type Perpanjangan = {
  /** Lama perpanjangan; hari pertama ikut dihitung. */
  hari?: number;
  /** Tanggal terakhir yang baru, pengganti `hari` (sewa saja). */
  berlakuSampai?: string;
  hariIni: string;
  tambahPerangkat?: string[];
  /** Mengganti kode instance Web (server dipasang ulang) atau menambah versi Web. */
  instanceWeb?: string;
  tambahWebsite?: string[];
  id: string;
};

/**
 * Isi lisensi perpanjangan dari lisensi lama yang sudah TERVERIFIKASI.
 *
 * Sewa: masa baru dimulai sehari setelah sewa lama berakhir, sehingga
 * perpanjangan lebih awal tidak membuang sisa hari. Bila sewa lama sudah
 * lewat, dimulai hari ini — klien tidak membayar hari yang sudah terlewat.
 * Beli putus: yang diperpanjang adalah paket pembaruan (`pembaruan_sampai`)
 * dengan aturan yang sama.
 */
export function rencanaPerpanjangan(lama: Lisensi, opsi: Perpanjangan): Lisensi {
  if (opsi.hari !== undefined && opsi.berlakuSampai !== undefined) {
    throw new Error("Pakai salah satu: --hari ATAU --berlaku-sampai.");
  }
  const perangkat = [...lama.perangkat];
  for (const kode of (opsi.tambahPerangkat ?? []).map(normalisasiKodePerangkat)) {
    if (!perangkat.includes(kode)) perangkat.push(kode);
  }
  const instanceWeb = opsi.instanceWeb
    ? normalisasiKodePerangkat(opsi.instanceWeb)
    : lama.instance_web;
  const website = [...(lama.website ?? [])];
  for (const alamat of (opsi.tambahWebsite ?? []).map((nilai) => nilai.trim().toLowerCase())) {
    if (alamat && !website.includes(alamat)) website.push(alamat);
  }
  const dasar = {
    ...lama,
    id: opsi.id,
    terbit: opsi.hariIni,
    perangkat,
    ...(instanceWeb === undefined ? {} : { instance_web: instanceWeb }),
    ...(website.length === 0 ? {} : { website }),
  };

  // Tanpa --hari/--berlaku-sampai: hanya perangkat/Web yang berubah, tanggal
  // lama dipertahankan apa adanya.
  if (opsi.hari === undefined && opsi.berlakuSampai === undefined) {
    const berubah =
      perangkat.length !== lama.perangkat.length ||
      instanceWeb !== lama.instance_web ||
      website.length !== (lama.website ?? []).length;
    if (!berubah) {
      throw new Error(
        "Tidak ada yang berubah. Pakai --hari, --berlaku-sampai, --tambah-perangkat, --instance-web, atau --tambah-website.",
      );
    }
    return validasiLisensi(dasar);
  }

  if (lama.jenis === "beli_putus") {
    if (opsi.hari === undefined) {
      throw new Error(
        "Lisensi beli_putus tidak punya berlaku_sampai; pakai --hari untuk paket pembaruan.",
      );
    }
    const mulai = lebihAkhir(tambahHari(lama.pembaruan_sampai, 1), opsi.hariIni);
    return validasiLisensi({ ...dasar, pembaruan_sampai: akhirSewa(mulai, opsi.hari) });
  }

  const akhirLama = lama.berlaku_sampai as string;
  const mulai = lebihAkhir(tambahHari(akhirLama, 1), opsi.hariIni);
  const berlakuSampai =
    opsi.hari !== undefined ? akhirSewa(mulai, opsi.hari) : (opsi.berlakuSampai as string);
  if (berlakuSampai <= akhirLama) {
    throw new Error(
      `Tanggal baru ${berlakuSampai} tidak memperpanjang sewa (berakhir ${akhirLama}).`,
    );
  }
  const pembaruanSampai = [
    lama.pembaruan_sampai,
    tambahTahun(opsi.hariIni, 1),
    berlakuSampai,
  ].reduce(lebihAkhir);
  return validasiLisensi({
    ...dasar,
    berlaku_sampai: berlakuSampai,
    pembaruan_sampai: pembaruanSampai,
  });
}

/** Tambah N tahun pada tanggal YYYY-MM-DD; 29 Februari jatuh ke 28 Februari. */
export function tambahTahun(tanggal: string, tahun: number): string {
  const [y, m, d] = tanggal.split("-") as [string, string, string];
  let hasil = `${String(Number(y) + tahun).padStart(4, "0")}-${m}-${d}`;
  if (!tanggalSah(hasil)) hasil = `${String(Number(y) + tahun).padStart(4, "0")}-${m}-28`;
  return hasil;
}
