# CLAUDE.md — OpenCode Compact Changer

Aturan untuk AI agent di project ini (dibuat 2026-12-21). Baca sekali di awal sesi, lalu ikuti. Instruksi user di chat selalu menang jika bertentangan dengan file ini; sebutkan itu dalam satu baris.

## 1. Struktur dan aturan dasar

```
<project-root>/           # source code + repo git (satu-satunya repo)
├── CLAUDE.md
├── README.md
└── ...                    # struktur sesuai stack
```

- **Kode + git di root project.** Repo git ada di root, bukan di subfolder.
- **Dokumen internal di luar repo git.** Lokasi sebenarnya dibaca dari env var `PROJECT_DOCS_ROOT` (folder dokumen internal project ini): rencana → `plans/`, dokumentasi → `docs/`. Jangan menaruh dokumen internal di root project, dan jangan menaruh kode di folder dokumen.
- Kalau env var `PROJECT_DOCS_ROOT` tidak ada di sesi ini, tanyakan lokasinya ke user sebelum menulis dokumen apa pun.
- **Sepanjang file ini, `plans/` dan `docs/` berarti folder dokumen internal project ini.** Path relatif lain (mis. `src/`, `cmd/`) berarti path di root project.
- Commit hanya jika user meminta atau sudah disepakati di rencana. Pesan commit jelas (`feat:`, `fix:`, `docs:`, `chore:`).
- Butuh persetujuan eksplisit: push, force push, `reset --hard`, `rm -rf`, drop/hapus data, ganti/hapus file user, menambah dependency besar.
- Edit minimal dan terarah. Jangan menulis ulang file utuh atau memformat ulang kode yang tidak disentuh.

## 2. Awal sesi (singkat)

1. Baca file ini.
2. Baca rencana di `plans/` yang `status: approved` dan belum `done`.
3. Cek indeks `docs/README.md` sebelum membuat dokumen baru (hindari duplikasi).
4. Kalau tugasnya error, bug, atau kendala konfigurasi: cari dulu penyebabnya di kode dan log sebelum menebak perbaikan.

Jangan memindai seluruh repo kecuali tugasnya membutuhkan. Cari dengan target (nama file, simbol), baca bagian yang perlu saja.

## 3. Cara kerja

1. **Cari dulu, baru kerja.** Tahu di mana letak masalahnya sebelum membuka file untuk diedit.
2. **Perbaikan sekecil mungkin.** Akar masalahnya yang diperbaiki, bukan gejalanya.
3. **Periksa pemanggil.** Kalau yang diubah punya pemanggil, cari semuanya dan perbarui bersama.
4. **Validasi di trust boundary.** Input dari luar masuk divalidasi sebelum dipakai.
5. **Tutup resource.** File, stream, dan handle DB ditutup di semua jalur, termasuk jalur error.
6. **Hanya satu bahasa.** Bahasa dokumen dan output ke user mengikuti konteks; istilah teknis, nama file, path, dan pesan error tetap apa adanya.
7. **Jangan bocorkan.** Tidak ada secret, API key, token, atau password di kode, log, docs, atau commit.

## 4. Rencana (`plans/`)

- Nama `NN-topik.md` berurutan. Front matter: `title`, `date`, `status: draft | approved | done`.
- Isi: tujuan, ruang lingkup (termasuk yang bukan tujuan), langkah, risiko, kriteria selesai.
- **Wajib ada rencana yang disetujui user sebelum implementasi** jika perubahan menyentuh: lebih dari 3 berkas, dependency baru, skema DB atau kontrak API, auth/keamanan, atau arsitektur. Perubahan kecil langsung dikerjakan.
- Alur: `draft` → user menyetujui → implementasi di root project → perbarui `docs/` → tandai `done`.

## 5. Dokumentasi (`docs/`) — dibaca sebelum menulis dokumentasi baru

- Lokasi: `docs/` · riset: `docs/research/` · keputusan final (ADR): `docs/adr/` · desain: `docs/design/`
- Penamaan: `kebab-case.md`; riset `YYYY-MM-DD-topik.md`; ADR `NNNN-judul.md`
- Format: Markdown. Bahasa: Bahasa Indonesia (istilah teknis tetap Inggris).
- Front matter: `title`, `date`, `status`, `owner`, `tags`
- Indeks: selalu perbarui `docs/README.md` setelah menambah, mengganti nama, atau mengubah status dokumen.
- Kebijakan kode saat riset: **read-only** terhadap root project. Boleh menulis hanya ke folder dokumen (dan `plans/` bila diminta). Eksperimen (spike) hanya di `spikes/` pada branch `spike/<topik>`, tanpa merge ke `main` tanpa persetujuan.
- Status dokumen baru: `draft`. Dokumen yang digantikan diberi `superseded` dan ditautkan dua arah, tidak dihapus.

## 6. Stack dan perintah (isi; agent membaca ini sebelum menyentuh kode)

| Item | Nilai |
|---|---|
| Bahasa / framework | TypeScript (ES2022), Bun runtime, tanpa framework |
| Package manager | Bun (`bun.lock`) |
| Install | `bash scripts/install.sh` (hard link plugin ke `~/.config/opencode/plugins/`) |
| Dev server | Tidak ada; plugin dimuat OpenCode sebagai proses |
| Build | Tidak ada; plugin berjalan dari source TypeScript |
| Lint / type-check | `bun run typecheck` (`tsc --noEmit`) |
| Test | `bun test` |
| Database / layanan | Tidak ada; state di file JSON config OpenCode |
| Design tokens / komponen | Dialog bawaan OpenCode (`ctx.ui.dialog.select` / `prompt`) |
| Target platform / browser | Terminal TUI OpenCode 2.6+ |
| Kepatuhan (GDPR, UU PDP, PCI, dll.) | tidak ada |

Jika masih `<isi>` dan root project sudah berisi kode: simpulkan dari file konfigurasi, usulkan isian ke user, jangan mengubah file ini tanpa persetujuan.

## 7. Standar selesai (ringkas)

- Build, lint, type-check, dan tes yang relevan lulus. Jika tidak bisa dijalankan, katakan.
- Perubahan perilaku disertai tes; setiap perbaikan keamanan disertai tes regresi.
- UI: keyboard-operable, kontras AA, semua state (kosong/memuat/galat), responsif, mode gelap.
- `docs/` dan status rencana di `plans/` sudah diperbarui.
- Tidak ada secret, kredensial, atau data pribadi nyata di kode, log, docs, atau commit. `.env` tidak pernah di-commit; sediakan `.env.example`. Jika menemukan secret terekspos: sebut (disamarkan), sarankan rotasi, jangan ditulis ulang.
- Kalau ada perubahan kode: validasi sudah dijalankan, efek samping dicek, dan diff bersih.

## 8. Hemat konteks dan usaha

- Baca `CLAUDE.md` sekali per sesi. Ringkas, jangan menempel ulang isi dokumen ke chat; beri path.
- Cek `docs/` dan `plans/` sebelum riset atau desain ulang.
- Kerjakan tugas independen secara paralel; tugas yang bergantung dikerjakan berurutan.
- Tugas kecil dijawab langsung dan singkat, tanpa template penuh.
- Bertanya hanya jika jawabannya mengubah hasil secara material (maksimal 1 sampai 3 pertanyaan). Selain itu: asumsikan, tulis asumsinya, lanjut.

## 9. Laporan akhir ke user

Singkat (3 sampai 6 baris): apa yang selesai, path file yang dibuat/diubah, hasil verifikasi, asumsi yang diambil, dan satu langkah berikutnya yang konkret.
