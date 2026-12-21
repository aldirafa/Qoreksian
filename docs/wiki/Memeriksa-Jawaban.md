# Memeriksa jawaban

Buka menu **Periksa jawaban**. Halaman ini memeriksa **satu jawaban** dengan satu soal dan satu rubrik. Untuk satu kelas sekaligus, lihat [Menilai satu kelas](Menilai-Satu-Kelas). Pastikan mesin AI sudah menyala (lihat [Memasang model AI](Memasang-Model-AI)).

## 1. Soal

Tempel soalnya. Soal membantu AI memahami maksud jawaban. Isi juga **Bahasa jawaban siswa** (misalnya Bahasa Indonesia, English, Basa Jawa).

## 2. Rubrik

Pilih salah satu:

- **Pakai rubrik tersimpan**
- **Upload file rubrik** (Word, Excel, PDF), lalu AI membacanya
- **Tempel teks rubrik**, lalu AI membacanya
- **Tulis sendiri** tanpa AI
- **Tidak punya rubrik**: minta draf rubrik dari AI, atau masukan saja tanpa skor

Rubrik yang dibaca atau dibuat AI **wajib dicek** sebelum dipakai. Penjelasan lengkap: [Rubrik](Rubrik).

## 3. Jawaban siswa

Isi **Nama siswa** (opsional) dan tempel **Jawaban**-nya.

## 4. Pengaturan penilaian

| Pengaturan                     | Penjelasan                                                                                                                                                                                |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Gaya feedback**              | **Ringkas** (default): alasan singkat, 2–3× lebih cepat. **Lengkap**: alasan 3–5 kalimat, lebih lama.                                                                                     |
| **Sapaan untuk siswa**         | Kata yang dipakai di **saran**: nama siswa (kalau nama kosong, dipakai "kamu"), "kamu", "Anda", atau sapaan lain, misalnya "Ananda" atau "Sampeyan". **Alasan** selalu ditujukan ke guru. |
| **Bahasa alasan dan saran**    | Bahasa yang dipakai AI untuk menulis.                                                                                                                                                     |
| **Kata kunci** (opsional)      | Kata atau frasa yang dicari di jawaban, bisa lebih dari satu. Lihat catatan di bawah.                                                                                                     |
| **Cek konsistensi** (opsional) | Setiap kriteria dinilai dua kali dengan cara berbeda. Kalau hasilnya beda, kriteria itu ditandai. Waktunya jadi sekitar 2×.                                                               |

### Tentang kata kunci

Kata kunci dicari **sama persis, plek ketiplek**, dengan pencarian biasa (bukan AI). Hanya huruf besar/kecil yang diabaikan. Artinya:

- Sinonim tidak terhitung.
- Kata berimbuhan tidak terhitung: "banjir" tidak cocok dengan "kebanjiran".
- Maksud yang tersirat tidak terhitung.

Jadi "tidak ditemukan" belum tentu berarti siswa tidak menjawabnya. Hasil kata kunci ditampilkan terpisah dan **tidak mengubah skor**.

## 5. Periksa

Klik **Periksa jawaban**. App menilai kriteria satu per satu dan menampilkan progresnya. Hasil tiap kriteria muncul begitu selesai. Klik **Hentikan** untuk berhenti di tengah jalan.

## 6. Hasil

- **Jawaban siswa** dengan kutipan bukti di-**highlight kuning** dan kata kunci di-**garis bawah**.
- Untuk tiap kriteria:
  - **Level** dan **Skor** usulan AI. Skor selalu berada di rentang level yang dipilih.
  - **Alasan (untuk guru)**: kenapa level itu yang paling cocok.
  - **Bukti dari jawaban**: kutipan dari jawaban siswa. Tanda ✓ berarti kutipan memang ada di jawaban; kutipan yang tidak ditemukan persis ditandai **perlu dicek**.
  - **Saran (untuk siswa)**: bisa langsung dibagikan ke siswa.
- Semua bisa diubah. Kalau level atau skor diubah, usulan asli AI tetap ditampilkan kecil di sebelahnya.
- **Jumlah skor kriteria** adalah penjumlahan skor rubrik, **bukan nilai akhir**.
- **Nilai akhir** dan **Catatan guru** diisi guru sendiri, sesuai aturan masing-masing. App tidak menghitung nilai akhir.

Di bawah judul hasil tertulis berapa lama penilaiannya, model, dan gaya yang dipakai, misalnya "Selesai dalam 1 menit 49 detik · Ringan (Qwen3.5 4B) · Ringkas". Rubrik yang dibaca atau disusun AI juga menampilkan lamanya.

Tombol-tombol berikut selalu terlihat di bagian bawah layar selama hasil ditampilkan:

- **Salin hasil**: menyalin semuanya sebagai teks, siap ditempel di WhatsApp, dokumen, dll.
- **Ekspor ke Excel**: file `.xlsx` berisi sheet **Penilaian** (per kriteria) dan **Info** (nama, soal, jawaban, kata kunci, jumlah skor, nilai akhir, catatan).
- **Periksa jawaban berikutnya**: mengosongkan nama dan jawaban; soal, rubrik, dan pengaturan tetap.

## Mode masukan saja

Kalau memilih **Masukan saja, tanpa skor**, AI menuliskan **kekuatan**, **kekurangan**, **bukti**, dan **saran**, tanpa level atau angka. Cocok untuk latihan yang tidak dinilai.
