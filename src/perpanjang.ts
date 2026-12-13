/**
 * bun run perpanjang <id-lisensi-lama> --hari 30 [opsi]
 *
 * Menerbitkan lisensi BARU dari lisensi lama: pemegang, jenis, daftar
 * perangkat, dan kunci-mobile disalin dari berkas `.lic` lama setelah tanda
 * tangannya diverifikasi — bukan dari teks register, yang bisa tersunting.
 *
 *   Sewa       : masa baru dimulai sehari setelah sewa lama berakhir (atau hari
 *                ini bila sudah lewat), jadi memperpanjang lebih awal tidak
 *                membuang sisa hari.
 *   Beli putus : yang diperpanjang adalah paket pembaruan (`pembaruan_sampai`).
 *
 * Opsi:
 *   --hari 30                          (lama perpanjangan; hari pertama ikut dihitung;
 *                                      tanpa --hari/--berlaku-sampai tanggal tidak berubah)
 *   --berlaku-sampai YYYY-MM-DD        (sewa: tanggal terakhir yang baru, pengganti --hari)
 *   --tambah-perangkat W-XXXX-...      (boleh diulang / dipisah koma)
 *   --instance-web S-XXXX-...          (mengganti kode instance Web, mis. server dipasang ulang)
 *   --tambah-website nama.domain       (boleh diulang / dipisah koma)
 */
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { jalankan } from "./cli";
import { hariIniWib, periksaLisensi, rencanaPerpanjangan } from "./format";
import { ambilProduk, bacaRahasia, bukaKunciPrivat } from "./kunci";
import { bacaRegister, cariDiRegister, cetakHasil, nomorOtomatis, terbitkan } from "./register";

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    hari: { type: "string" },
    "berlaku-sampai": { type: "string" },
    "tambah-perangkat": { type: "string", multiple: true, default: [] },
    "instance-web": { type: "string" },
    "tambah-website": { type: "string", multiple: true, default: [] },
  },
  allowPositionals: true,
});

jalankan(async () => {
  const idLama = positionals[0];
  if (!idLama) {
    throw new Error("Pakai: bun run perpanjang <id-lisensi-lama> --hari 30");
  }
  const baris = cariDiRegister(bacaRegister(), idLama);
  if (!existsSync(baris.berkas)) throw new Error(`Berkas lisensi lama hilang: ${baris.berkas}`);

  const dataProduk = ambilProduk(baris.produk);
  const lama = periksaLisensi(readFileSync(baris.berkas, "utf8"), dataProduk.publicKey);
  const hariIni = hariIniWib();
  const baru = rencanaPerpanjangan(lama, {
    hari: values.hari === undefined ? undefined : Number(values.hari),
    berlakuSampai: values["berlaku-sampai"],
    hariIni,
    tambahPerangkat: values["tambah-perangkat"].flatMap((nilai) => nilai.split(",")),
    instanceWeb: values["instance-web"],
    tambahWebsite: values["tambah-website"].flatMap((nilai) => nilai.split(",")),
    id: nomorOtomatis(hariIni),
  });

  const kunci = bukaKunciPrivat(baru.produk, await bacaRahasia(`Passphrase "${baru.produk}": `));
  const { teks, berkas } = terbitkan(baru, kunci, dataProduk.publicKey);
  const sebelum =
    lama.jenis === "sewa"
      ? `sewa lama berakhir ${lama.berlaku_sampai}`
      : `pembaruan lama sampai ${lama.pembaruan_sampai}`;
  cetakHasil(baru, teks, berkas, `Perpanjangan dari ${lama.id} (${sebelum})`);
});
