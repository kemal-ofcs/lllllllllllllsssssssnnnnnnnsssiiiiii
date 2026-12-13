/** Jalankan perintah CLI: kesalahan dicetak sebagai satu kalimat, bukan stack trace. */
export function jalankan(utama: () => Promise<void> | void) {
  Promise.resolve()
    .then(utama)
    .catch((error: unknown) => {
      console.error(`Gagal: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    });
}
