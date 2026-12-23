# Rubrik

Qoreksian menilai **berdasarkan rubrik guru**. Tanpa rubrik, AI tidak memberi skor, karena angka tanpa dasar bisa terlihat meyakinkan padahal mengarang.

## Bentuk rubrik yang didukung

Rubrik terdiri dari beberapa **kriteria**. Tiap kriteria bisa punya:

- **Level dengan satu skor**, misalnya Sangat Baik = 4, Baik = 3, Cukup = 2, Kurang = 1.
- **Level dengan rentang skor**, misalnya Sangat Baik = 41–50, Baik = 31–40.
- **Tanpa level**, hanya skor maksimal, misalnya "Isi: maks 30". AI lalu mengusulkan skor 0–30.

## Upload file rubrik

| Format                          | Catatan                                                                                  |
| ------------------------------- | ---------------------------------------------------------------------------------------- |
| Word (`.docx`)                  | Tabel paling rapi terbaca.                                                               |
| Excel (`.xlsx`, `.xls`, `.ods`) | Sel yang digabung (_merge_) didukung.                                                    |
| PDF                             | Hanya PDF berisi teks. Tabel di PDF kadang berantakan; PDF hasil scan tidak bisa dibaca. |
| Teks (`.txt`, `.md`, `.csv`)    |                                                                                          |

File Word lama (`.doc`) belum didukung. Buka di Word lalu **Save As** `.docx`.

AI membaca rubrik lalu menampilkannya di **editor**. Kalau soalnya tertulis di file, soal ikut terisi.

**Wajib dicek:** nama kriteria, deskripsi level, dan skornya. Model kecil kadang salah membaca, terutama tabel yang rumit. Semua bisa diubah di editor: tambah atau hapus kriteria dan level, ubah skor terendah–tertinggi.

Membaca rubrik butuh waktu sekitar 1–2 menit di laptop biasa.

## Tulis sendiri

Klik **Tulis sendiri** untuk mengisi kriteria, level, dan skor secara manual tanpa AI.

## Tidak punya rubrik

| Pilihan                                        | Kelebihan                                                                                    | Risiko                                                                  |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Buatkan draf rubrik dari soal** (disarankan) | Penilaian tetap punya dasar dan skor. Rubrik bisa disimpan dan dipakai lagi, jadi konsisten. | Draf AI bisa kurang pas dengan maksud soal. **Wajib dicek dan diedit.** |
| **Masukan saja, tanpa skor**                   | Cepat, tanpa menyiapkan rubrik.                                                              | Masukan untuk siswa berbeda bisa tidak konsisten, dan tidak ada skor.   |

Untuk draf rubrik, Anda bisa menambahkan kunci jawaban atau catatan untuk AI.

## Menyimpan dan memakai ulang

Klik **Simpan rubrik** setelah dicek. Rubrik tersimpan muncul di menu **Rubrik tersimpan** (tombol **Pakai** dan **Hapus**) dan di pilihan **Pakai rubrik tersimpan…** pada halaman Periksa jawaban.

### Memakai rubrik di laptop lain

Di menu **Rubrik tersimpan**, tiap rubrik punya dua tombol lagi:

- **Ekspor ke Excel**: menyimpan rubrik sebagai file Excel (sheet **Rubrik** dan **Info**). Salin file itu ke laptop lain, lalu buka **Rubrik tersimpan → Impor file rubrik**. Rubrik dimuat persis sama, **tanpa AI**, jadi mesin AI tidak perlu menyala. File ini juga bisa dipilih lewat **Unggah file** di halaman Periksa jawaban.
- **Salin teks**: menyalin rubrik sebagai teks rapi untuk ditempel ke WhatsApp atau dokumen. Kalau teks itu ditempel balik ke app, rubrik dibaca AI seperti teks biasa.

File Excel itu boleh diedit di Excel (misalnya memperbaiki deskripsi level), asal urutan kolom dan sheet **Info** tidak diubah. Satu baris adalah satu level; nama kriteria boleh dikosongkan di baris berikutnya untuk kriteria yang sama.

Rubrik disimpan di laptop sebagai file JSON, di folder data app:

| Sistem  | Lokasi                                                   |
| ------- | -------------------------------------------------------- |
| Windows | `%APPDATA%\id.qoreksian.app\rubrics`                     |
| Mac     | `~/Library/Application Support/id.qoreksian.app/rubrics` |
| Linux   | `~/.local/share/id.qoreksian.app/rubrics`                |
