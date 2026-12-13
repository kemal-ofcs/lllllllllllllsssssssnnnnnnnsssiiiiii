# Alat Pembuat Lisensi — Kemal Office Studio

Menerbitkan lisensi offline bertanda tangan Ed25519 (format `LIS1`) untuk
aplikasi-aplikasi Kemal Office Studio. Satu folder ini melayani banyak produk:
tiap produk punya kode `kos-<aplikasi>` dan pasangan kuncinya sendiri.

Butuh [Bun](https://bun.sh). Tidak ada dependensi yang perlu dipasang.

## Aturan paling penting

- **`kunci/` berisi PRIVATE KEY.** Siapa pun yang memegangnya (plus
  passphrase-nya) bisa menerbitkan lisensi sah tanpa batas.
- **Cadangkan `kunci/`, `produk.json`, dan passphrase-nya di dua tempat
  offline** (misalnya flashdisk dan password manager). Kalau hilang, kamu tidak
  bisa lagi menerbitkan lisensi untuk aplikasi yang sudah beredar.
- **Jangan pernah** memasukkan `kunci/` ke git, Google Drive publik, atau
  repo aplikasi. `.gitignore` di sini sudah mengecualikannya.

## 1. Sekali per aplikasi: buat kunci

```bash
bun run keygen kos-absensi --nama "Absensi (Kemal Office Studio)"
```

Passphrase diminta dua kali (minimal 12 karakter). Salin **Public key** yang
dicetak ke kode aplikasinya. Untuk Manajemen Sekolah:
`web-desktop/src-tauri/src/desktop/license.rs` → `PRODUCT_PUBLIC_KEY_HEX`,
lalu jalankan `bun run scripts/sync-rust-modules.ts` dari `mobile/`.
Public key aman dibagikan.

## 2. Menerbitkan lisensi

```bash
# Beli putus, tidak dikunci ke perangkat, masa pembaruan 1 tahun (bawaan)
bun run buat kos-absensi --pemegang "SMK Maju Jaya"

# Dikunci ke dua PC (kode perangkat dikirim klien dari layar lisensi aplikasi)
bun run buat kos-absensi --pemegang "SMK Maju Jaya" \
  --perangkat W-1A2B-3C4D-5E6F-7A8B,W-0000-1111-2222-3333

# PC dan HP sekaligus, HP juga wajib terdaftar
bun run buat kos-absensi --pemegang "SMK Maju Jaya" \
  --perangkat W-1A2B-3C4D-5E6F-7A8B,A-9999-8888-7777-6666 --kunci-mobile

# Sewa 120 hari (hari terbit ikut dihitung)
bun run buat kos-absensi --pemegang "SMK Maju Jaya" --jenis sewa --hari 120

# Uji coba = sewa pendek
bun run buat kos-absensi --pemegang "SMK Coba" --jenis sewa --hari 14

# Versi Web di server sekolah (jaringan lokal): cukup kode server
bun run buat kos-absensi --pemegang "SMK Maju Jaya" \
  --instance-web S-4C1D-88AA-02F3-7B19

# Versi Web yang terbuka ke internet: kode server + alamatnya
bun run buat kos-absensi --pemegang "SMK Maju Jaya" \
  --instance-web S-4C1D-88AA-02F3-7B19 --website absensi.smkmajujaya.sch.id

# Web, PC, dan HP dalam satu lisensi
bun run buat kos-absensi --pemegang "SMK Maju Jaya" \
  --perangkat W-1A2B-3C4D-5E6F-7A8B,A-9999-8888-7777-6666 --kunci-mobile \
  --instance-web S-4C1D-88AA-02F3-7B19
```

| Opsi | Arti |
|---|---|
| `--jenis` | `beli_putus` (bawaan) atau `sewa` |
| `--hari` | Sewa: lama sewa dalam hari. Hari terbit ikut dihitung: sewa 30 hari yang terbit 24 Sep berlaku sampai 23 Okt |
| `--berlaku-sampai` | Sewa: tanggal terakhir, pengganti `--hari`. Setelah tanggal ini aplikasi masuk mode baca-saja |
| `--pembaruan-sampai` | Versi aplikasi yang **dibangun** setelah tanggal ini masuk mode baca-saja. Bawaan: terbit + 1 tahun (untuk sewa, minimal sampai sewa berakhir) |
| `--perangkat` | Kode perangkat, boleh diulang atau dipisah koma. Kosong = tidak dikunci |
| `--kunci-mobile` | HP juga harus tercantum di `--perangkat` |
| `--instance-web` | Kode server Web (awalan `S`), tampil di layar aktivasi dan halaman `/setup`. Tanpa ini lisensi tidak berlaku di versi Web |
| `--website` | Alamat tempat versi Web boleh dibuka, boleh diulang atau dipisah koma. Hanya nama domain, bukan alamat IP. Kosong = alamat apa pun (dipakai pemasangan jaringan lokal) |
| `--id` | Nomor lisensi. Bawaan: `LIS-<tahun>-<urut>` |

Hasilnya:
- berkas `terbit/<produk>/<id>_<nama>.lic`, bisa dikirim ke klien atau
  isinya ditempel lewat WhatsApp;
- satu baris baru di `terbit/register.csv`, riwayat semua lisensi yang pernah
  kamu terbitkan.

**Masa sewa dihitung sejak lisensi DITERBITKAN**, bukan sejak klien memasangnya
(aplikasi offline tidak bisa membuktikan kapan ia dipasang). Terbitkan tepat
sebelum dikirim.

**Klien dengan banyak perangkat:** cukup SATU lisensi. Klien memasang aplikasi
di semua perangkat, mengirim semua kode perangkat yang tampil di layar pertama,
lalu kamu menerbitkan satu `.lic` berisi semua kode itu. Klien memasangnya di
perangkat pertama; perangkat lain memilih "bergabung ke database lembaga yang
sudah berlisensi".

**Menambah perangkat atau memperpanjang** = terbitkan lisensi baru dengan
daftar/tanggal yang diperbarui. Klien memasangnya dari Pengaturan → Lisensi di
**satu** perangkat saja; perangkat lain ikut lewat sinkronisasi.

### Versi Web

Kode server berbeda dari kode perangkat: ia lahir di DATABASE server, bukan di
komputernya. Memindahkan database ke mesin lain tidak mengubah kodenya.
Database yang dibuat baru menghasilkan kode baru, dan lisensinya perlu
diterbitkan ulang dengan `perpanjang --instance-web`.

`--website` menolak alamat IP dengan sengaja. Alamat IP jaringan lokal tidak
unik (hampir setiap sekolah punya `192.168.1.10`), jadi lisensi yang "dikunci"
ke IP sebenarnya tidak terkunci ke apa pun. Pemasangan jaringan lokal dikunci
lewat kode server saja.

## 3. Memperpanjang lisensi

```bash
# Sewa: tambah 30 hari, dihitung mulai sehari setelah sewa lama berakhir
bun run perpanjang LIS-2026-0003 --hari 30

# Hanya menambah perangkat (tanggal tidak berubah; cocok untuk beli putus)
bun run perpanjang LIS-2026-0003 --tambah-perangkat W-5555-6666-7777-8888

# Sekalian menambah perangkat baru
bun run perpanjang LIS-2026-0003 --hari 30 --tambah-perangkat W-5555-6666-7777-8888

# Sekalian menambah versi Web, atau mengganti kode server yang dipasang ulang
bun run perpanjang LIS-2026-0003 --hari 30 --instance-web S-4C1D-88AA-02F3-7B19
bun run perpanjang LIS-2026-0003 --hari 30 --tambah-website absensi.smkmajujaya.sch.id

# Sampai tanggal tertentu
bun run perpanjang LIS-2026-0003 --berlaku-sampai 2027-06-30

# Beli putus: tambah paket pembaruan 1 tahun
bun run perpanjang LIS-2026-0001 --hari 365
```

- Nomor lisensi lama dilihat di `terbit/register.csv`.
- Pemegang, jenis, daftar perangkat, dan kolom versi Web disalin dari berkas `.lic` lama setelah
  tanda tangannya diverifikasi, jadi tidak ada kode perangkat yang terlewat.
- **Sewa** diperpanjang mulai sehari setelah sewa lama berakhir: memperpanjang
  lebih awal tidak membuang sisa hari. Kalau sewa lama sudah lewat, dimulai
  hari ini.
- **Beli putus** tidak punya masa berlaku; yang diperpanjang adalah paket
  pembaruan (versi aplikasi baru yang boleh dipakai).
- Hasilnya lisensi BARU (nomor baru, berkas `.lic` baru). Klien memasangnya
  sekali di satu perangkat: saat sewa sudah habis lewat dialog "Aktifkan
  lisensi", atau lebih awal lewat Pengaturan → Lisensi → "Ganti lisensi"
  (Superadmin).

## 4. Memeriksa lisensi

```bash
bun run periksa terbit/kos-absensi/LIS-2026-0001_smk-maju-jaya.lic
bun run periksa "LIS1.eyJ2Ijox..."
```

## Memakai di aplikasi lain

1. `bun run keygen kos-<nama-aplikasi>`, misalnya `kos-crm` atau `kos-pos`.
   Awalan `kos-` (Kemal Office Studio) menandai semua produkmu, sedangkan
   bagian setelahnya membuat tiap aplikasi punya kunci sendiri, jadi lisensi
   satu aplikasi tidak pernah sah di aplikasi lain.
2. Salin pemeriksa `LIS1` ke aplikasinya. Contoh acuannya: `license.rs` di
   Manajemen Sekolah. Aturan validasinya harus sama persis dengan `src/format.ts`.
3. Uji pemeriksa itu dengan vektor di `test/format.test.ts`.

## Tes

```bash
bun test
```

Vektor `VEKTOR_V1`/`VEKTOR_V2`/`VEKTOR_V3` dan daftar aturan versi Web juga diuji di `license.rs` Manajemen Sekolah. Kalau
`src/format.ts` diubah, ubah juga pemeriksa di aplikasinya, lalu pastikan tes di
semua tempat lulus. Manajemen Sekolah punya DUA pemeriksa: `license.rs` (Desktop
dan Mobile) dan `web-desktop/src/lib/server/license.ts` (server Web).
