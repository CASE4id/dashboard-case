# Sumber Buku Panduan

`buku-panduan.html` + `img/` adalah sumber dari `docs/Buku-Panduan-Dashboard-PraKTIk.pdf`.

- Ubah teks di `buku-panduan.html`, lalu cetak ulang ke PDF: buka file di Chrome/Edge → **Print** → **Save as PDF**
  (ukuran A4, aktifkan *Background graphics*), atau dengan Playwright: `node render.js "$PWD/buku-panduan.html" ../Buku-Panduan-Dashboard-PraKTIk.pdf`.
- Tangkapan layar dashboard dibuat ulang dengan `node shots.js "$PWD/img"` dari folder repositori (perlu Playwright dan server lokal `python3 -m http.server 8101 --bind 127.0.0.1`). Gambar `p_*.png` (Cek Data untuk data per provinsi) berasal dari panduan data provinsi lama.
- Buku ini (v2.0) menggabungkan Buku Panduan umum dan Panduan Menambah Data per Provinsi. Bab 5 = data per provinsi.
- Kotak "jalur klik" GitHub adalah ilustrasi; tangkapan layar GitHub asli dapat ditambahkan ke `img/` dan disisipkan dengan `<figure><img src="img/NAMA.png"></figure>`.
