/**
 * Vektor kembar: string VEKTOR_* di sini WAJIB sama persis dengan yang diuji di
 * pemeriksa aplikasi (Manajemen Sekolah: `web-desktop/src-tauri/src/desktop/license.rs`,
 * modul `tests`, dan `web-desktop/src/lib/server/license.test.ts`). Ed25519 deterministik, jadi kunci uji + isi yang sama selalu
 * menghasilkan teks yang sama byte demi byte.
 */
import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import {
  akhirSewa,
  alamatWebsiteSah,
  kunciPrivatDariSeed,
  type Lisensi,
  periksaLisensi,
  publicKeyHex,
  rencanaPerpanjangan,
  tambahTahun,
  tandaTangani,
  tanggalSah,
} from "../src/format";

const KUNCI_UJI = kunciPrivatDariSeed(Buffer.alloc(32, 1));
const PUBLIC_UJI = "8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c";

const ISI_V1: Lisensi = {
  v: 1,
  produk: "kos-absensi",
  id: "LIS-2026-0001",
  pemegang: "SPPG Uji Vektor",
  jenis: "sewa",
  terbit: "2026-09-23",
  pembaruan_sampai: "2027-09-23",
  berlaku_sampai: "2027-09-23",
  perangkat: ["W-1A2B-3C4D-5E6F-7A8B"],
  kunci_mobile: false,
};
const VEKTOR_V1 =
  "LIS1.eyJ2IjoxLCJwcm9kdWsiOiJrb3MtYWJzZW5zaSIsImlkIjoiTElTLTIwMjYtMDAwMSIsInBlbWVnYW5nIjoiU1BQRyBVamkgVmVrdG9yIiwiamVuaXMiOiJzZXdhIiwidGVyYml0IjoiMjAyNi0wOS0yMyIsInBlbWJhcnVhbl9zYW1wYWkiOiIyMDI3LTA5LTIzIiwiYmVybGFrdV9zYW1wYWkiOiIyMDI3LTA5LTIzIiwicGVyYW5na2F0IjpbIlctMUEyQi0zQzRELTVFNkYtN0E4QiJdLCJrdW5jaV9tb2JpbGUiOmZhbHNlfQ.mZd_W7LOv0CTY3GS9PjkRpLObWV7znUwvhBkYBorZJttYTlSAxSdiIjGsNkgmlinP8iXiTVXJ0G81WSqS_WCAQ";

const ISI_V2: Lisensi = {
  v: 1,
  produk: "kos-absensi",
  id: "LIS-2026-0002",
  pemegang: "SPPG Nusantara — Cabang Timur",
  jenis: "beli_putus",
  terbit: "2026-09-23",
  pembaruan_sampai: "2027-09-23",
  berlaku_sampai: null,
  perangkat: [],
  kunci_mobile: false,
};
const VEKTOR_V2 =
  "LIS1.eyJ2IjoxLCJwcm9kdWsiOiJrb3MtYWJzZW5zaSIsImlkIjoiTElTLTIwMjYtMDAwMiIsInBlbWVnYW5nIjoiU1BQRyBOdXNhbnRhcmEg4oCUIENhYmFuZyBUaW11ciIsImplbmlzIjoiYmVsaV9wdXR1cyIsInRlcmJpdCI6IjIwMjYtMDktMjMiLCJwZW1iYXJ1YW5fc2FtcGFpIjoiMjAyNy0wOS0yMyIsImJlcmxha3Vfc2FtcGFpIjpudWxsLCJwZXJhbmdrYXQiOltdLCJrdW5jaV9tb2JpbGUiOmZhbHNlfQ.SJNWqONTGK2IoCbHUtvTNO3meDdRHqtjc-TJx3s1hTbVp1zTPlLQOITVKO5b20uH1o81MnTeL4KC5RLD5SjMCQ";

// Lisensi yang mencakup versi Web: dikunci ke satu instance server dan satu
// alamat. Kolom `instance_web`/`website` hanya ditulis bila diisi, jadi V1 dan
// V2 di atas tidak berubah satu byte pun.
const ISI_V3: Lisensi = {
  v: 1,
  produk: "kos-absensi",
  id: "LIS-2026-0003",
  pemegang: "SMK Uji Web",
  jenis: "beli_putus",
  terbit: "2026-10-01",
  pembaruan_sampai: "2027-10-01",
  berlaku_sampai: null,
  perangkat: [],
  kunci_mobile: false,
  instance_web: "S-4C1D-88AA-02F3-7B19",
  website: ["absensi.smk-uji.sch.id"],
};
const VEKTOR_V3 =
  "LIS1.eyJ2IjoxLCJwcm9kdWsiOiJrb3MtYWJzZW5zaSIsImlkIjoiTElTLTIwMjYtMDAwMyIsInBlbWVnYW5nIjoiU01LIFVqaSBXZWIiLCJqZW5pcyI6ImJlbGlfcHV0dXMiLCJ0ZXJiaXQiOiIyMDI2LTEwLTAxIiwicGVtYmFydWFuX3NhbXBhaSI6IjIwMjctMTAtMDEiLCJiZXJsYWt1X3NhbXBhaSI6bnVsbCwicGVyYW5na2F0IjpbXSwia3VuY2lfbW9iaWxlIjpmYWxzZSwiaW5zdGFuY2Vfd2ViIjoiUy00QzFELTg4QUEtMDJGMy03QjE5Iiwid2Vic2l0ZSI6WyJhYnNlbnNpLnNtay11amkuc2NoLmlkIl19.yQHXDd8mv3E5n-hVioCL1lsLo-hkRZMlu8ZwPFoIyUNUw3rhvSMQznjxw18pc7glNk4FRfjMwylsg30rDrkbAw";

function payloadMentah(isi: Record<string, unknown>) {
  return Buffer.from(JSON.stringify(isi), "utf8").toString("base64url");
}

describe("vektor kembar", () => {
  test("public key uji", () => {
    expect(publicKeyHex(KUNCI_UJI)).toBe(PUBLIC_UJI);
  });
  test("tanda tangan deterministik", () => {
    expect(tandaTangani(ISI_V1, KUNCI_UJI)).toBe(VEKTOR_V1);
    expect(tandaTangani(ISI_V2, KUNCI_UJI)).toBe(VEKTOR_V2);
    expect(tandaTangani(ISI_V3, KUNCI_UJI)).toBe(VEKTOR_V3);
  });
  test("vektor terverifikasi dan terbaca utuh", () => {
    expect(periksaLisensi(VEKTOR_V1, PUBLIC_UJI)).toEqual(ISI_V1);
    expect(periksaLisensi(VEKTOR_V2, PUBLIC_UJI)).toEqual(ISI_V2);
    expect(periksaLisensi(VEKTOR_V3, PUBLIC_UJI)).toEqual(ISI_V3);
  });
  test("spasi dan baris baru di tengah teks dibuang (cermin compact_license_text)", () => {
    const terpotong = `  ${VEKTOR_V1.slice(0, 120)}\r\n${VEKTOR_V1.slice(120, 200)} \t${VEKTOR_V1.slice(200)}\n`;
    expect(periksaLisensi(terpotong, PUBLIC_UJI)).toEqual(ISI_V1);
  });
});

describe("penolakan", () => {
  test("satu karakter payload diubah", () => {
    const [a, p, s] = VEKTOR_V1.split(".") as [string, string, string];
    const diubah = `${a}.${p.slice(0, -2)}${p.endsWith("Q") ? "R" : "Q"}${p.slice(-1)}.${s}`;
    expect(() => periksaLisensi(diubah, PUBLIC_UJI)).toThrow();
  });
  test("public key lain", () => {
    const lain = publicKeyHex(kunciPrivatDariSeed(Buffer.alloc(32, 2)));
    expect(() => periksaLisensi(VEKTOR_V1, lain)).toThrow("Tanda tangan");
  });
  test("awalan salah", () => {
    expect(() => periksaLisensi(VEKTOR_V1.replace("LIS1", "LIS2"), PUBLIC_UJI)).toThrow();
  });
  test("kolom tidak dikenal ditolak walau tanda tangannya sah", () => {
    // Ditandatangani langsung, melewati tandaTangani(), seperti penerbit lain yang ceroboh.
    const masukan = `LIS1.${payloadMentah({ ...ISI_V1, maks_perangkat: 99 })}`;
    const sig = crypto.sign(null, Buffer.from(masukan), KUNCI_UJI).toString("base64url");
    expect(() => periksaLisensi(`${masukan}.${sig}`, PUBLIC_UJI)).toThrow("tidak dikenal");
  });
  test("aturan isi", () => {
    const t = (ubah: Partial<Lisensi>) => () => tandaTangani({ ...ISI_V1, ...ubah }, KUNCI_UJI);
    expect(t({ jenis: "beli_putus" })).toThrow("beli_putus");
    expect(t({ berlaku_sampai: null })).toThrow("berlaku_sampai");
    expect(t({ pembaruan_sampai: "2026-01-01" })).toThrow("pembaruan_sampai");
    expect(t({ perangkat: ["w-1a2b-3c4d-5e6f-7a8b"] })).toThrow("Kode perangkat");
    expect(t({ perangkat: ["W-1A2B-3C4D-5E6F-7A8B", "W-1A2B-3C4D-5E6F-7A8B"] })).toThrow("ganda");
    expect(t({ pemegang: " SPPG" })).toThrow("pemegang");
    expect(t({ produk: "Absensi" })).toThrow("produk");
    expect(t({ terbit: "2026-02-30" })).toThrow("terbit");
  });
});

// Vektor aturan versi Web. Daftar yang sama diuji di `license.rs`
// (`web_fields_match_issuer`) dan di pemeriksa server Web (`license.test.ts`).
describe("versi Web", () => {
  const t = (ubah: Record<string, unknown>) => () =>
    tandaTangani({ ...ISI_V3, ...ubah } as Lisensi, KUNCI_UJI);

  test("instance saja sudah sah; website opsional", () => {
    const { website: _website, ...tanpaWebsite } = ISI_V3;
    expect(periksaLisensi(tandaTangani(tanpaWebsite, KUNCI_UJI), PUBLIC_UJI)).toEqual(
      tanpaWebsite,
    );
  });

  test("kode instance", () => {
    expect(t({ instance_web: "W-4C1D-88AA-02F3-7B19" })).toThrow("Kode instance Web tidak sah.");
    expect(t({ instance_web: "s-4c1d-88aa-02f3-7b19" })).toThrow("Kode instance Web tidak sah.");
    expect(t({ instance_web: null })).toThrow("Kode instance Web tidak sah.");
    // Kode instance tidak pernah boleh menumpang di daftar perangkat: daftar itu
    // jadi tidak kosong, lalu semua Desktop ikut wajib terdaftar.
    expect(t({ perangkat: ["S-4C1D-88AA-02F3-7B19"] })).toThrow("Kode perangkat tidak sah");
  });

  test("website wajib ditemani instance", () => {
    const { instance_web: _instance, ...tanpaInstance } = ISI_V3;
    expect(() => tandaTangani(tanpaInstance, KUNCI_UJI)).toThrow(
      "website hanya berlaku bersama instance_web.",
    );
  });

  test("daftar website", () => {
    expect(t({ website: [] })).toThrow("Daftar website harus berupa array berisi 1-10 alamat.");
    expect(t({ website: "absensi.smk-uji.sch.id" })).toThrow("Daftar website");
    expect(t({ website: Array.from({ length: 11 }, (_, i) => `a${i}.sch.id`) })).toThrow(
      "Daftar website",
    );
    expect(t({ website: ["a.sch.id", "a.sch.id"] })).toThrow("Alamat website ganda: a.sch.id.");
  });

  test("alamat website", () => {
    for (const sah of ["absensi.smk-uji.sch.id", "sekolah.id", "a1.b2.co", "xn--80ak6aa92e.com"]) {
      expect(alamatWebsiteSah(sah)).toBe(true);
    }
    for (const tidakSah of [
      "192.168.1.10",
      "localhost",
      "Absensi.Sekolah.id",
      "https://sekolah.id",
      "sekolah.id:3000",
      "sekolah.id/",
      "*.sekolah.id",
      "-a.sekolah.id",
      "a-.sekolah.id",
      "sekolah..id",
      "sekolah.id.",
      "sekolah.123",
      "a.b",
      `${"a".repeat(64)}.id`,
      "",
      42,
      null,
    ]) {
      expect(alamatWebsiteSah(tidakSah)).toBe(false);
    }
    expect(t({ website: ["192.168.1.10"] })).toThrow("Alamat website tidak sah: 192.168.1.10.");
  });

  test("perpanjangan membawa kolom Web, bisa mengganti instance dan menambah alamat", () => {
    const sama = rencanaPerpanjangan(ISI_V3, { hari: 365, hariIni: "2027-09-01", id: "X" });
    expect(sama.instance_web).toBe(ISI_V3.instance_web);
    expect(sama.website).toEqual(ISI_V3.website);

    const diubah = rencanaPerpanjangan(ISI_V3, {
      hari: 365,
      hariIni: "2027-09-01",
      id: "X",
      instanceWeb: "s-0000-1111-2222-3333",
      tambahWebsite: ["Absensi.SMK-Uji.sch.id", "ppdb.smk-uji.sch.id"],
    });
    expect(diubah.instance_web).toBe("S-0000-1111-2222-3333");
    expect(diubah.website).toEqual(["absensi.smk-uji.sch.id", "ppdb.smk-uji.sch.id"]);

    // Lisensi tanpa versi Web tidak tiba-tiba mendapat kolomnya.
    const tanpaWeb = rencanaPerpanjangan(ISI_V2, { hari: 365, hariIni: "2027-09-01", id: "X" });
    expect("instance_web" in tanpaWeb).toBe(false);
    expect("website" in tanpaWeb).toBe(false);
  });
});

describe("perpanjangan", () => {
  const sewa: Lisensi = {
    ...ISI_V1,
    id: "LIS-2026-0003",
    terbit: "2026-09-24",
    berlaku_sampai: "2027-01-21",
    pembaruan_sampai: "2027-09-24",
  };

  test("sewa diperpanjang lebih awal: mulai sehari setelah sewa lama berakhir", () => {
    const baru = rencanaPerpanjangan(sewa, {
      hari: 30,
      hariIni: "2027-01-16",
      id: "LIS-2027-0001",
    });
    expect(baru.berlaku_sampai).toBe("2027-02-20");
    expect(baru.terbit).toBe("2027-01-16");
    expect(baru.id).toBe("LIS-2027-0001");
    expect(baru.pemegang).toBe(sewa.pemegang);
    expect(baru.perangkat).toEqual(sewa.perangkat);
    expect(baru.pembaruan_sampai).toBe("2028-01-16");
  });

  test("sewa yang sudah lewat: mulai hari ini", () => {
    const baru = rencanaPerpanjangan(sewa, { hari: 30, hariIni: "2027-03-01", id: "X" });
    expect(baru.berlaku_sampai).toBe("2027-03-30");
  });

  test("tanggal eksplisit harus benar-benar memperpanjang", () => {
    expect(
      rencanaPerpanjangan(sewa, { berlakuSampai: "2027-06-30", hariIni: "2027-01-16", id: "X" })
        .berlaku_sampai,
    ).toBe("2027-06-30");
    expect(() =>
      rencanaPerpanjangan(sewa, { berlakuSampai: "2027-01-10", hariIni: "2027-01-16", id: "X" }),
    ).toThrow("tidak memperpanjang");
    expect(() => rencanaPerpanjangan(sewa, { hariIni: "2027-01-16", id: "X" })).toThrow(
      "Tidak ada yang berubah",
    );
    expect(() =>
      rencanaPerpanjangan(sewa, {
        hari: 30,
        berlakuSampai: "2027-06-30",
        hariIni: "2027-01-16",
        id: "X",
      }),
    ).toThrow("salah satu");
  });

  test("hanya tambah perangkat: tanggal lama dipertahankan", () => {
    const baru = rencanaPerpanjangan(ISI_V2, {
      hariIni: "2027-09-01",
      id: "X",
      tambahPerangkat: ["a-992b-2c7c-c952-4817"],
    });
    expect(baru.perangkat).toContain("A-992B-2C7C-C952-4817");
    expect(baru.berlaku_sampai).toBe(ISI_V2.berlaku_sampai);
    expect(baru.pembaruan_sampai).toBe(ISI_V2.pembaruan_sampai);
  });

  test("tambah perangkat tanpa menggandakan yang sudah ada", () => {
    const baru = rencanaPerpanjangan(sewa, {
      hari: 30,
      hariIni: "2027-01-16",
      id: "X",
      tambahPerangkat: ["w-1a2b-3c4d-5e6f-7a8b", "A-9999-8888-7777-6666"],
    });
    expect(baru.perangkat).toEqual(["W-1A2B-3C4D-5E6F-7A8B", "A-9999-8888-7777-6666"]);
  });

  test("beli putus: yang diperpanjang paket pembaruan", () => {
    const baru = rencanaPerpanjangan(ISI_V2, { hari: 365, hariIni: "2027-09-01", id: "X" });
    // Mulai 2027-09-24; 365 hari (hari pertama ikut) melewati 29 Feb 2028.
    expect(baru.pembaruan_sampai).toBe("2028-09-22");
    expect(baru.berlaku_sampai).toBeNull();
    expect(() =>
      rencanaPerpanjangan(ISI_V2, { berlakuSampai: "2028-01-01", hariIni: "2027-09-01", id: "X" }),
    ).toThrow("beli_putus");
  });
});

describe("tanggal", () => {
  test("validasi kalender", () => {
    expect(tanggalSah("2028-02-29")).toBe(true);
    expect(tanggalSah("2027-02-29")).toBe(false);
    expect(tanggalSah("2026-13-01")).toBe(false);
  });
  test("akhir sewa: hari terbit ikut dihitung", () => {
    expect(akhirSewa("2026-09-24", 1)).toBe("2026-09-24");
    expect(akhirSewa("2026-09-24", 30)).toBe("2026-10-23");
    expect(akhirSewa("2026-09-24", 120)).toBe("2027-01-21");
    expect(akhirSewa("2028-02-28", 2)).toBe("2028-02-29");
    expect(() => akhirSewa("2026-09-24", 0)).toThrow();
    expect(() => akhirSewa("2026-09-24", 1.5)).toThrow();
  });
  test("tambah tahun", () => {
    expect(tambahTahun("2026-09-23", 1)).toBe("2027-09-23");
    expect(tambahTahun("2028-02-29", 1)).toBe("2029-02-28");
  });
});
