/**
 * bun run buat <produk> --pemegang "Nama Lembaga" [opsi]
 *
 * Opsi:
 *   --jenis beli_putus|sewa                 (bawaan: beli_putus)
 *   --hari 120                              (sewa: lama sewa, hari terbit ikut dihitung)
 *   --berlaku-sampai YYYY-MM-DD             (sewa: tanggal terakhir, pengganti --hari)
 *   --pembaruan-sampai YYYY-MM-DD           (bawaan: terbit + 1 tahun, minimal sampai sewa berakhir)
 *   --perangkat W-XXXX-XXXX-XXXX-XXXX       (boleh diulang / dipisah koma; kosong = tidak dikunci)
 *   --kunci-mobile                          (HP juga wajib terdaftar)
 *   --instance-web S-XXXX-XXXX-XXXX-XXXX    (kode instance server Web; tanpa ini lisensi tidak berlaku di Web)
 *   --website absensi.sekolah.sch.id        (boleh diulang / dipisah koma; kosong = alamat apa pun)
 *   --id LIS-2026-0001                      (bawaan: nomor urut otomatis)
 *   --terbit YYYY-MM-DD                     (bawaan: hari ini, WIB)
 */
import { parseArgs } from "node:util";
import { jalankan } from "./cli";
import {
  akhirSewa,
  hariIniWib,
  type Jenis,
  type Lisensi,
  normalisasiKodePerangkat,
  tambahTahun,
} from "./format";
import { ambilProduk, bacaRahasia, bukaKunciPrivat } from "./kunci";
import { cetakHasil, nomorOtomatis, terbitkan } from "./register";

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    pemegang: { type: "string" },
    jenis: { type: "string", default: "beli_putus" },
    "pembaruan-sampai": { type: "string" },
    "berlaku-sampai": { type: "string" },
    hari: { type: "string" },
    perangkat: { type: "string", multiple: true, default: [] },
    "kunci-mobile": { type: "boolean", default: false },
    "instance-web": { type: "string" },
    website: { type: "string", multiple: true, default: [] },
    id: { type: "string" },
    terbit: { type: "string" },
  },
  allowPositionals: true,
});

function gagal(pesan: string): never {
  console.error(pesan);
  process.exit(1);
}

jalankan(async () => {
  const produk =
    positionals[0] ?? gagal('Pakai: bun run buat <produk> --pemegang "Nama Lembaga" [opsi]');
  const dataProduk = ambilProduk(produk);
  const pemegang = values.pemegang?.trim() || gagal("--pemegang wajib diisi.");
  const terbit = values.terbit ?? hariIniWib();

  const perangkat = values.perangkat
    .flatMap((nilai) => nilai.split(","))
    .map(normalisasiKodePerangkat)
    .filter(Boolean);

  const website = values.website
    .flatMap((nilai) => nilai.split(","))
    .map((nilai) => nilai.trim().toLowerCase())
    .filter(Boolean);
  const instanceWeb = values["instance-web"]
    ? normalisasiKodePerangkat(values["instance-web"])
    : undefined;

  if (values.hari && values["berlaku-sampai"]) {
    gagal("Pakai salah satu: --hari ATAU --berlaku-sampai.");
  }
  if (values.jenis === "beli_putus" && (values.hari || values["berlaku-sampai"])) {
    gagal("Lisensi beli_putus tidak punya masa berlaku. Pakai --jenis sewa.");
  }
  const berlakuSampai = values.hari
    ? akhirSewa(terbit, Number(values.hari))
    : (values["berlaku-sampai"] ?? null);
  const setahun = tambahTahun(terbit, 1);
  const pembaruanSampai =
    values["pembaruan-sampai"] ??
    (berlakuSampai && berlakuSampai > setahun ? berlakuSampai : setahun);

  const lisensi: Lisensi = {
    v: 1,
    produk,
    id: values.id ?? nomorOtomatis(terbit),
    pemegang,
    jenis: values.jenis as Jenis,
    terbit,
    pembaruan_sampai: pembaruanSampai,
    berlaku_sampai: berlakuSampai,
    perangkat,
    kunci_mobile: values["kunci-mobile"],
    ...(instanceWeb === undefined ? {} : { instance_web: instanceWeb }),
    ...(website.length === 0 ? {} : { website }),
  };

  const kunci = bukaKunciPrivat(produk, await bacaRahasia(`Passphrase "${produk}": `));
  const { teks, berkas } = terbitkan(lisensi, kunci, dataProduk.publicKey);
  cetakHasil(lisensi, teks, berkas, values.hari ? `Sewa ${values.hari} hari` : undefined);
});
