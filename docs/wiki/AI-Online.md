# AI online (opsional)

Bawaannya, Qoreksian memproses semuanya di laptop Anda tanpa internet. Kalau laptop terlalu lambat atau tulisan tangan siswa sulit dibaca AI lokal, Anda bisa memakai layanan AI online dengan **API key milik Anda sendiri**. Ini pilihan, bukan keharusan, dan bisa dimatikan kapan saja.

Pengaturannya ada di **Model AI → AI online (opsional)** dan berlaku untuk seluruh app.

## Tiga pilihan

| Pilihan                                 | Yang terjadi                                                                                                                 | Plus                                                                                           | Minus                                                                                                                    | Yang dikirim                                                                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tidak, semua di laptop ini** (bawaan) | Membaca foto dan menilai memakai AI lokal                                                                                    | Data siswa tidak pernah keluar dari laptop. Gratis, tetap jalan tanpa internet.                | Lambat di laptop biasa. AI lokal kadang salah baca tulisan tangan yang sulit.                                            | Tidak ada                                                                                                                                                     |
| **Hanya membaca foto**                  | Foto tulisan tangan dibaca AI online, lalu dinilai AI lokal seperti biasa                                                    | Membaca foto jauh lebih cepat dan biasanya lebih tepat. Teks yang sudah diketik tidak dikirim. | Butuh internet dan API key. Foto keluar dari laptop. Mesin AI lokal tetap harus dinyalakan untuk menilai.                | Foto halaman jawaban, termasuk apa pun yang tertulis di kertasnya (misalnya nama siswa)                                                                       |
| **Membaca foto dan menilai**            | Semua jawaban, termasuk yang diketik, dibaca dan dinilai AI online. Begitu juga **Periksa jawaban** dan draf rubrik dari AI. | Paling cepat; mesin AI lokal tidak perlu dinyalakan. Model online besar biasanya lebih teliti. | Semua jawaban siswa keluar dari laptop. Layanan berbayar menagih per pemakaian; kuota gratis bisa habis di tengah jalan. | Foto, teks jawaban, soal, rubrik, dan contoh jawaban yang sudah Anda nilai (kalibrasi). Nama siswa ikut terkirim hanya kalau saran menyapa siswa dengan nama. |

Apa pun pilihannya, **nilai dari AI tetap usulan**. Anda yang memutuskan nilai akhir.

## Layanan yang bisa dipakai

| Layanan                | Catatan                                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Google Gemini**      | Google AI Studio memberi kuota gratis harian. Di kuota gratis, Google boleh memakai data yang dikirim untuk memperbaiki layanannya.                                                                                                                     |
| **OpenRouter**         | Satu key untuk banyak model, termasuk beberapa model gratis. Kebijakan data tergantung penyedia model yang dipakai.                                                                                                                                     |
| **Anthropic (Claude)** | Berbayar. Model bawaan `claude-opus-5-6` mensyaratkan Anthropic menyimpan data request selama 30 hari.                                                                                                                                                  |
| **OpenAI-compatible**  | Server apa pun yang mengikuti format OpenAI: OpenAI, Groq, atau server di komputer sendiri seperti Ollama dan LM Studio. Alamatnya harus `https://`, kecuali server di komputer ini (`localhost`). Untuk membaca foto, model harus bisa membaca gambar. |

Nama model bisa diganti. Kosongkan untuk memakai model bawaan.

## Langkah

1. Buka **Model AI**, gulir ke **AI online (opsional)**.
2. Pilih **Hanya membaca foto** atau **Membaca foto dan menilai**.
3. Pilih layanan, lalu tempel API key dan klik **Simpan key**. Key disimpan di keychain sistem (Windows Credential Manager, macOS Keychain, atau Secret Service di Linux) dan hanya dikirim ke layanan itu. Key tidak pernah disimpan di file tugas.
4. Baca penjelasan apa saja yang dikirim, lalu klik **Saya setuju**. Sampai langkah ini selesai, semuanya tetap diproses di laptop.

Setelah aktif, Beranda menampilkan ikon awan dan menyebut layanan yang dipakai. Izin bisa dicabut dengan **Cabut izin**; izin berlaku per layanan, jadi berganti layanan berarti menyetujui lagi.

## Kalau layanan online bermasalah

Kalau internet putus, key salah, kuota habis, atau layanan menolak, antrian **dijeda** dengan pesan yang menjelaskan sebabnya. Hasil yang sudah ada tetap tersimpan. Anda bisa:

- memperbaiki masalahnya lalu klik **Lanjutkan**, atau
- klik **Lanjutkan dengan AI lokal** untuk menyelesaikan sisa antrian di laptop ini. Pengaturan AI online tidak berubah. Tombol ini muncul kalau mesin AI lokal sudah menyala.

## Catatan

- Jawaban dari layanan online tidak tampil kata demi kata; hasilnya muncul sekaligus.
- Waktu dan model yang dipakai tercatat di setiap hasil, misalnya "Google Gemini (gemini-3.8-flash)".
- AI online hanya ada di app desktop.
