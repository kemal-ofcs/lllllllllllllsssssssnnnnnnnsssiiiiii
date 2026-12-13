# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Offline Ed25519 license issuer (`LIS1` format) for Kemal Office Studio apps. One folder serves many products, each with its own `kos-<app>` code and keypair. `README.md` (Indonesian) is the operator manual with every CLI option and example. Code, comments, and user-facing messages are in Indonesian; keep them that way.

## Commands

Requires [Bun](https://bun.sh). There are no dependencies to install, and no build, lint, or typecheck config. Bun runs the TypeScript directly.

```bash
bun test                      # all tests
bun test -t "versi Web"       # tests matching a name
bun run keygen <produk> [--nama "..."]
bun run buat <produk> --pemegang "..." [options]
bun run perpanjang <id-lama> --hari 30 [options]
bun run periksa <file.lic | "LIS1...">   # no passphrase needed
```

`keygen`, `buat`, and `perpanjang` read the passphrase from a TTY prompt, or from `LISENSI_PASSPHRASE` when there is no TTY. Claude's shell has no TTY, so they fail unless that variable is set.

## Live data

`kunci/` and `terbit/` are production state, not fixtures. Paths are fixed relative to `src/` (`AKAR` in `src/kunci.ts`) and there is no dry-run, so every successful `buat` or `perpanjang` consumes a license number, writes a `.lic`, and appends to the register. To try the CLI, copy the project to a temp directory. Tests touch neither folder: they sign with a key derived from a fixed seed.

- `kunci/<produk>.pem`: passphrase-encrypted private keys. Don't read or copy them. `keygen` and `tulisKunciPrivat` refuse to overwrite on purpose, because a replaced key orphans every license in the field.
- `produk.json`: product list and public keys. Safe to share.
- `terbit/register.csv`: history of issued licenses and the source of auto-numbering.

## Architecture

`src/format.ts` is pure logic with no file access: the format definition, `validasiLisensi`, signing and verifying, date math, and `rencanaPerpanjangan` (renewal planning). This is where tests aim.

`src/buat.ts`, `perpanjang.ts`, `keygen.ts`, and `periksa.ts` are thin CLI entry points. `buat` and `perpanjang` both issue through `terbitkan` in `src/register.ts`, which signs, verifies the result against the public key registered in `produk.json` (not the key just used), writes the `.lic`, then appends to the register. Keep issuance on that single path.

### The format is a contract with shipped apps

The signature covers the literal bytes of `LIS1.<payload base64url>`, so verifiers never re-serialize JSON. Issuer output must still stay byte-stable, because `test/format.test.ts` asserts exact strings (`VEKTOR_V1`/`V2`/`V3`).

The validation rules are duplicated in other repos, and the vectors are shared with them. For Manajemen Sekolah these are `web-desktop/src-tauri/src/desktop/license.rs` (Desktop and Mobile) and `web-desktop/src/lib/server/license.ts` (Web server). When `format.ts` rules change, those checkers must change too and all their tests must pass.

Validators reject unknown fields, even on a correctly signed license. A new field is therefore rejected by already-installed apps until they ship an updated checker. To add one:

1. Update the `Lisensi` type, `KUNCI_LISENSI`, `urutkan`, and `validasiLisensi` in `format.ts`.
2. Make it optional and write it only when set, as with `instance_web` and `website`, so existing vectors stay byte-identical.
3. Append any register column at the end of `KOLOM` in `register.ts`, never in the middle. Older, shorter rows must stay readable.

### Rules that are easy to break

- Website addresses reject IP addresses deliberately: LAN IPs aren't unique, so LAN installs lock through `instance_web` only. `alamatWebsiteSah` avoids a combined regex so the Rust checker can mirror it line by line.
- Dates are `YYYY-MM-DD` strings compared lexically, and "today" is WIB (`hariIniWib`). Rental days count the issue day: 30 days issued on 24 Sep ends 23 Oct.
- A rental renewal starts the day after the old end date, or today if it has already lapsed, so renewing early loses no days. For `beli_putus`, renewal extends `pembaruan_sampai` instead.
- `perpanjang` copies the holder and devices from the old `.lic` after verifying its signature, never from the editable register text. It finds that file through the register's `berkas` column, which holds absolute paths, so moving this folder breaks renewals until those paths are rewritten.
- License numbers are global across products: `nomorOtomatis` takes the highest `LIS-<year>-` number across the register and `.lic` file names, plus one, and `terbitkan` refuses a number already used. Count both sources, because a hand-edited register once caused numbers to be reissued.
- `LIS-2026-0021`, `0024`, and `0029` each belong to two licenses for that reason. They are signed, so they can't be renumbered, and `perpanjang` refuses them rather than guess. Issue a new license with `buat` if one needs renewing.

## Products

`kos-absensi` is Manajemen Sekolah / Absensi SPPG. `kos-absensi-perusahaan` is Absensi Perusahaan. Issuing, renewing, or installing the checker in another app is covered by the user-level `kelola-lisensi-kos` skill.

## Terms

`sewa` = rental, `beli_putus` = perpetual, `pemegang` = license holder, `perangkat` = device, `terbit` = issue date, `berlaku_sampai` = license end date, `pembaruan_sampai` = last app build date covered by the license.
