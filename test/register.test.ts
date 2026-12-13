import { describe, expect, test } from "bun:test";
import { type BarisRegister, cariDiRegister, nomorBerikutnya } from "../src/register";

describe("nomor lisensi", () => {
  test("lanjut dari nomor tertinggi pada tahun terbit", () => {
    expect(nomorBerikutnya([], "2026-11-02")).toBe("LIS-2026-0001");
    expect(nomorBerikutnya(["LIS-2026-0001", "LIS-2026-0030"], "2026-11-02")).toBe("LIS-2026-0031");
    expect(nomorBerikutnya(["LIS-2026-0030"], "2027-01-01")).toBe("LIS-2027-0001");
  });
  test("baris register rusak tidak menurunkan nomor", () => {
    expect(nomorBerikutnya(["LIS-2026-0028", "LIS-2026-0029_kos-uji"], "2026-11-02")).toBe(
      "LIS-2026-0029",
    );
    // Nama berkas `.lic` ikut dihitung, jadi nomor dari baris rusak tetap aman.
    expect(
      nomorBerikutnya(["LIS-2026-0028", "LIS-2026-0029_kos-uji", "LIS-2026-0029"], "2026-11-02"),
    ).toBe("LIS-2026-0030");
  });
});

describe("cari di register", () => {
  const baris = (id: string, produk: string) => ({ id, produk, pemegang: "X" }) as BarisRegister;

  test("nomor tunggal ditemukan, nomor tak dikenal ditolak", () => {
    const daftar = [baris("LIS-2026-0001", "kos-a")];
    expect(cariDiRegister(daftar, "LIS-2026-0001").produk).toBe("kos-a");
    expect(() => cariDiRegister(daftar, "LIS-2026-0002")).toThrow("tidak ada");
  });
  test("nomor ganda ditolak, bukan mengambil yang pertama", () => {
    const daftar = [baris("LIS-2026-0001", "kos-a"), baris("LIS-2026-0001", "kos-b")];
    expect(() => cariDiRegister(daftar, "LIS-2026-0001")).toThrow("dipakai 2 lisensi");
  });
});
