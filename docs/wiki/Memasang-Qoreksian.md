# Memasang Qoreksian

## Laptop yang didukung

| Sistem  | Minimal                                                       | Installer                        |
| ------- | ------------------------------------------------------------- | -------------------------------- |
| Windows | Windows 10/11, RAM 8 GB                                       | `.exe` (disarankan) atau `.msi`  |
| Mac     | macOS 13.3+, **Apple Silicon** (M1 atau lebih baru), RAM 8 GB | `.dmg`                           |
| Linux   | RAM 8 GB                                                      | `.AppImage`, `.deb`, atau `.rpm` |

Mac dengan prosesor Intel **tidak didukung**, karena mesin AI yang dipakai (llama.cpp) tidak menyediakan versi untuk Mac Intel.

Siapkan juga ruang disk kosong: sekitar **4 GB** untuk model Ringan atau **8 GB** untuk model Standar (lihat [Memasang model AI](Memasang-Model-AI)).

## Mengambil installer

Belum ada rilis resmi. Selama uji coba, installer dibuat lewat GitHub Actions (workflow **Build installers**) dan dibagikan oleh pengembang. Begitu ada rilis, installer bisa diunduh dari halaman [Releases](https://github.com/aldirafa/qoreksian/releases).

## Peringatan saat membuka app

Installer belum memakai _code signing_, jadi sistem operasi akan memberi peringatan. Ini wajar untuk app yang belum di-sign; lakukan langkah di bawah **hanya untuk installer dari sumber resmi proyek ini**.

### Windows

Saat muncul layar biru **"Windows protected your PC"** (SmartScreen):

1. Klik **More info**.
2. Klik **Run anyway**.

### Mac

1. Buka file `.dmg`, lalu seret **Qoreksian** ke folder **Applications**.
2. Buka **Terminal** dan jalankan:

   ```sh
   xattr -cr "/Applications/Qoreksian.app"
   ```

3. Buka Qoreksian seperti biasa.

Tanpa langkah 2, macOS akan bilang app "rusak" (_damaged_). Perintah itu hanya menghapus tanda "diunduh dari internet".

### Linux

- `.AppImage`: klik kanan → Properties → izinkan dijalankan sebagai program, atau `chmod +x Qoreksian*.AppImage`.
- `.deb` / `.rpm`: pasang lewat pengelola paket seperti biasa.

## Langkah berikutnya

Saat pertama dibuka, app menampilkan **panduan awal** empat langkah: janji privasi, cek RAM dan model AI, beberapa tips, lalu pilihan mulai dari mana. Panduan ini bisa dilewati dan dibuka lagi dari **Beranda → Buka lagi panduan awal**.

Pasang model AI: [Memasang model AI](Memasang-Model-AI).
