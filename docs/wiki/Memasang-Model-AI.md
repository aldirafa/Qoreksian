# Memasang model AI

Model AI adalah "otak" yang memeriksa jawaban. Model hanya perlu dipasang **sekali**; setelah itu app bisa dipakai tanpa internet.

Buka menu **Model AI**. App menampilkan RAM laptop dan memberi rekomendasi.

## Pilih Ringan atau Standar

| Pilihan     | Model       | Ukuran | Cocok untuk                                              |
| ----------- | ----------- | ------ | -------------------------------------------------------- |
| **Ringan**  | Qwen3.5 4B  | 3,2 GB | Laptop RAM 8 GB. Lebih cepat, penilaian cukup baik.      |
| **Standar** | Gemma 4 12B | 6,9 GB | Laptop RAM 16 GB atau lebih. Lebih teliti, lebih lambat. |

App merekomendasikan **Standar** kalau RAM laptop sekitar 16 GB atau lebih, selain itu **Ringan**. Boleh memasang keduanya dan memilih salah satu saat dipakai.

## Cara 1: download

Klik **Download** pada model yang dipilih. Kalau terputus, tombolnya berubah jadi **Lanjutkan download**.

- Download bisa dilanjutkan kalau internet terputus.
- Setiap file dicek keasliannya (SHA-256). File yang rusak ditolak.
- App mengecek ruang disk sebelum mulai.

## Cara 2: dari flashdisk (tanpa internet)

Cocok untuk sekolah dengan internet terbatas: satu guru download, lalu dibagikan.

**Di laptop yang sudah punya model:**

1. Buka **Model AI** → **Pasang dari flashdisk** → **Buka folder model**.
2. Salin isi folder itu (folder per model) ke flashdisk.

**Di laptop tujuan:**

1. Buka **Model AI** → **Pasang dari flashdisk**.
2. Klik **Pilih folder** dan pilih folder model di flashdisk, atau **Pilih file .gguf** untuk memilih file satu per satu.
3. App mengecek keaslian file, lalu menyalinnya.

## Menyalakan mesin AI

Di bagian **Mesin AI**, pilih model lalu klik **Nyalakan**. Halaman **Periksa jawaban** juga punya tombol **Nyalakan** kalau mesin belum menyala.

**Diproses dengan:**

- **Otomatis (disarankan):** pakai GPU kalau hasilnya benar. Beberapa GPU lama memberi hasil kacau (misalnya "GGGG…"); app mendeteksinya, pindah ke CPU, dan mengingatnya untuk laptop itu.
- **GPU** atau **CPU saja:** kalau ingin memaksa salah satu.

## Seberapa cepat?

Gunakan menu **Tes kecepatan** untuk mengukur laptop Anda. Angka yang sudah kami ukur (menilai satu kriteria, gaya Ringkas):

| Perangkat                             | Model   | Waktu        |
| ------------------------------------- | ------- | ------------ |
| MacBook Air M1, RAM 8 GB              | Ringan  | ±24 detik    |
| Windows 11, i7-8700T, RAM 12 GB (CPU) | Ringan  | ±36 detik    |
| Server tanpa GPU (4 vCPU)             | Ringan  | ±17–40 detik |
| Server tanpa GPU (4 vCPU)             | Standar | ±75 detik    |

Jawaban dengan rubrik 3 kriteria berarti kira-kira 3× angka di atas.
