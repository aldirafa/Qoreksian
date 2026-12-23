# Hasil benchmark

## Desember 2026: `simpati-antipati`

13 siswa × 4 kriteria = 52 skor, dibandingkan dengan skor guru. Gaya Lengkap, tanpa cek
konsistensi, CPU 4 core. Hasil mentah ada di [`results/`](results/).

| Putaran                              | Model   | Sama persis | Selisih ≤1 | Rata-rata selisih jumlah skor per siswa | Selisih ≥2 |
| ------------------------------------ | ------- | ----------- | ---------- | --------------------------------------- | ---------- |
| Laptop guru (Windows), prompt `main` | Ringan  | 33/52       | 51/52      | 0,62                                    | 1          |
| Prompt `main`                        | Ringan  | 34/52       | 48/52      | 0,85                                    | 4          |
| Aturan memilih level v1              | Ringan  | 28/52       | 50/52      | 0,77                                    | 2          |
| Aturan memilih level v2              | Ringan  | 33/52       | 48/52      | 1,15                                    | 4          |
| Prompt `main`                        | Standar | 33/52       | 48/52      | 1,54                                    | 4          |

Kecenderungan per kriteria (AI − guru; positif berarti AI lebih murah hati):

| Putaran             | Faktor | Mekanisme | Bukti | Kesimpulan |
| ------------------- | ------ | --------- | ----- | ---------- |
| Laptop guru, Ringan | −0,15  | 0,00      | 0,00  | +0,46      |
| `main`, Ringan      | −0,31  | −0,08     | −0,23 | +0,54      |
| v1, Ringan          | −0,54  | −0,08     | −0,31 | +0,46      |
| v2, Ringan          | +0,08  | 0,00      | 0,00  | +0,46      |
| `main`, Standar     | +0,23  | 0,00      | +0,62 | +0,54      |

### Kesimpulan

- **Semua putaran berhenti di sekitar 63% sama persis dan 92–98% selisih paling banyak 1.**
  Perbedaan antar-putaran sebesar perbedaan antara dua mesin yang menjalankan prompt dan model
  yang sama (33 vs 34). Jadi perbedaan sekecil itu belum bisa dibaca sebagai perbaikan.
- **Aturan memilih level umum tidak membantu.** v1 (ragu → pilih lebih rendah, contoh rekaan
  bukan bukti) membuat AI terlalu pelit. v2 (lebih lunak) kembali ke angka baseline. Keduanya
  tidak dimasukkan ke app.
- **Model yang lebih besar tidak lebih dekat dengan guru di soal ini.** Standar (Gemma 12B)
  sama persis 33/52, tapi lebih murah hati, terutama di Bukti Empiris, dan selisih jumlah
  skornya paling besar.
- **Kesimpulan Kritis selalu terlalu tinggi (sekitar +0,5) di semua putaran dan model.** Guru
  menurunkan nilai kesimpulan yang tidak didukung penjelasan sebelumnya, padahal rubriknya
  tidak menyebut syarat itu.
- **Sebagian besar selisih berasal dari tafsiran guru yang tidak tertulis di rubrik**, misalnya
  contoh hipotetis dihitung sebagai bukti lemah (level 2), atau kesimpulan yang "loncat".
  AI hanya membaca rubrik, jadi cara paling menjanjikan adalah memberi AI tafsiran itu:
  catatan penilaian dari guru per kriteria, atau contoh jawaban yang sudah dinilai guru.
- Jawaban di tengah-tengah masih jarang di data ini (guru memilih yang paling bagus dan
  paling kurang). Dataset kedua dengan sebaran nilai yang lebih rata akan membantu.

### Temuan sampingan

- llama-server menyimpan cache prompt di RAM sampai 8 GiB secara bawaan. Model 12B sampai
  dihentikan sistem karena RAM habis. App sekarang menjalankan llama-server dengan
  `--cache-ram 0`.

### Aturan yang diuji

v1:

> Cara memilih level: bandingkan jawaban dengan deskripsi setiap level, mulai dari yang tertinggi.
> Pilih level tertinggi yang SEMUA syaratnya benar-benar terlihat di jawaban; jika ragu di antara
> dua level, pilih yang lebih rendah. Jika deskripsi level menyebut jumlah (misalnya 1, 2, atau
> minimal 3), hitung dulu berapa yang benar-benar ada di jawaban, sebutkan jumlah itu di 'alasan',
> lalu pilih level yang sesuai dengan jumlah itu. Bukti, data, atau contoh dihitung sebagai bukti
> nyata hanya jika konkret: menyebut peristiwa, tokoh, tempat, waktu, angka, atau sumber tertentu.
> Contoh umum atau rekaan ('misalnya ada seseorang yang...') adalah ilustrasi, bukan bukti nyata.
> Kesimpulan atau saran dalam jawaban dinilai dari seberapa kuat ia didukung penjelasan
> sebelumnya. Kesimpulan yang muncul tiba-tiba atau tidak dijelaskan dasarnya tidak layak mendapat
> level tertinggi. Klaim yang tidak dijelaskan atau tidak didukung tidak dihitung sebagai analisis.
> 'alasan' harus sesuai dengan level yang dipilih: jelaskan mengapa jawaban memenuhi level itu dan,
> jika bukan level tertinggi, apa yang kurang untuk naik satu level.

v2 mengganti kalimat pertama dengan "pilih level yang deskripsinya paling sesuai", menghitung
contoh rekaan sebagai "bukti yang lemah: kurang tepat atau kurang mendukung", meminta AI
memeriksa apakah setiap hal di kesimpulan sudah dibahas sebelumnya, dan menghapus kalimat
tentang klaim yang tidak didukung.
