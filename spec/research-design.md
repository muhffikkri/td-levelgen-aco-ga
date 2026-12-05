# Rancangan Penelitian Tower Defense

> Acuan masalah, metode, dan pipeline. Rincian eksperimen ada di `experiments.md`; spesifikasi implementasi ada di `system-spec.md`.

## Status informasi

- **Dikonfirmasi**: secara eksplisit disetujui dalam percakapan.
- **Baseline percakapan**: rancangan tercatat tetapi angka/metode belum seluruhnya disahkan.
- **Rekomendasi pilot**: nilai awal untuk diuji, bukan parameter optimal.
- **TBD**: harus diputuskan sebelum implementasi/studi terkait; jangan ditebak.

## Tujuan dan metode

Penelitian mengoptimalkan rancangan level Tower Defense, terutama lintasan musuh dan komposisi wave/batch, dengan **loose hybridization ACO–GA–NSGA-II**. ACO mengonstruksi lintasan, GA mengoptimalkan komposisi musuh, dan NSGA-II menyeleksi solusi gabungan berdasarkan dua objective. Posisi tower ditetapkan sebelum optimasi dan dibekukan.

Pertanyaan penelitian: (1) bagaimana performa hybrid dibanding algoritma utama pembanding; (2) kontribusi komponen ACO, GA, NSGA-II; (3) pengaruh parameter; (4) kualitas, keragaman, dan karakteristik gameplay solusi Pareto. Protokol statistik dan ambang keberhasilan masih TBD.

## Model lingkungan

| Unsur            | Ketentuan                                                          | Status                                               |
| ---------------- | ------------------------------------------------------------------ | ---------------------------------------------------- |
| Arena            | Grid 15 × 15, indeks 0–14                                          | Baseline percakapan                                  |
| Spawn/Base       | S=(0,7), G=(14,7)                                                  | Dikonfirmasi                                         |
| Region           | 3 × 3 macro-region, tiap region 5 × 5                              | Baseline; membantu mengorganisasi/membatasi kandidat |
| Tower            | 8 total: Basic ×2, Sniper ×3, Splash ×3                            | Baseline percakapan                                  |
| Penempatan tower | Coverage heatmap untuk memilih kandidat, kemudian posisi dibekukan | Pendekatan dikonfirmasi; koordinat final TBD         |
| Tower per region | Region boleh kosong; tidak diwajibkan satu tower per region        | Dikonfirmasi                                         |
| Wave             | 5 wave, 3 slot batch per wave                                      | Baseline percakapan                                  |
| Tipe musuh       | Basic (B), Fast (F), Tank (T)                                      | Baseline percakapan                                  |

Baseline atribut musuh yang tercatat: Basic HP 100, speed 1.0, Base damage 1; Fast HP 60, speed 1.8, damage 1; Tank HP 350, speed 0.6, damage 3. Angka ini bersifat provisional sampai dikunci dalam konfigurasi eksperimen. Atribut tower, koordinat tower, aturan combat, dan parameter simulator belum seluruhnya final.

## Representasi path dan batch

Path berbentuk `[S,W1,...,WK,G]`, dengan jumlah waypoint internal variabel dan dibatasi `K_min ≤ K ≤ K_max`. Batas numeriknya TBD. Setiap segmen harus ortogonal dan valid. ACO memilih kandidat waypoint langsung dari grid; ia tidak memilih urutan region makro terlebih dahulu. Region 3 × 3 berfungsi sebagai pembatas/pengorganisasi kandidat. Sel tower tidak boleh dilalui. Titik belok hasil konstruksi menjadi waypoint path.

Setiap batch adalah pasangan `(tipe,jumlah)`. Tiga slot tersedia per wave dan batch kosong diperbolehkan (`count=0`, tipe diabaikan). Kromosom baseline: 5 × 3 pasangan atau 30 nilai primitif. Batas jumlah batch/wave/total yang pernah diusulkan masih rekomendasi pilot, bukan keputusan final.

## Struktur kromosom dan solusi gabungan

Satu kandidat level (individu) menggabungkan dua representasi keputusan:

`X = (P, C_W)`

- `P` adalah lintasan yang dikonstruksi ACO, bukan kromosom yang diubah oleh crossover GA.
- `C_W` adalah kromosom wave/batch yang dioptimalkan GA.

### Representasi lintasan ACO

Lintasan ditulis sebagai urutan koordinat:

`P = [S, W1, W2, ..., WK, G]`

`S=(0,7)` dan `G=(14,7)` tetap. `W1...WK` adalah waypoint internal; `K_min ≤ K ≤ K_max`, dengan kedua batas masih TBD. ACO memilih waypoint dari kandidat sel grid dan hanya menerima koneksi ortogonal yang valid. Jumlah waypoint dapat bervariasi dalam batas tersebut. Titik belok lintasan konstruksi menjadi waypoint path. Karena ACO yang membangun representasi ini, crossover uniform pada gen koordinat bukan operator utama.

### Kromosom musuh GA

Setiap slot batch menyimpan satu pasangan gen yang diperlakukan sebagai blok:

`B[k,j] = (T[k,j], N[k,j])`

`T` adalah tipe musuh (`B`, `F`, atau `T`), sedangkan `N` adalah jumlah musuh. Jika `N=0`, slot batch kosong dan nilai tipe diabaikan. Untuk lima wave dan tiga slot batch per wave:

`C_W = [B[1,1], B[1,2], B[1,3], ..., B[5,3]]`

atau, jika setiap pasangan diratakan menjadi gen primitif:

`C_W = [T[1,1], N[1,1], T[1,2], N[1,2], ..., T[5,3], N[5,3]]`

Dengan demikian ada 15 blok batch atau 30 nilai primitif: 15 gen kategori tipe dan 15 gen integer jumlah. Contoh ilustratif:

| Wave | Batch 1 | Batch 2 | Batch 3 |
| ---- | ------- | ------- | ------- |
| 1    | (B,5)   | (B,3)   | (B,5)   |
| 2    | (F,4)   | kosong  | (T,2)   |

Contoh ini menjelaskan encoding, bukan parameter skenario final. Crossover GA memilih blok batch utuh agar tipe dan jumlah tidak terpisah. Mutasi tipe mengganti kategori musuh; mutasi jumlah mengubah nilai integer dengan tetap mematuhi constraint yang kelak dibekukan. Nilai batas dan aturan repair masih TBD/rekomendasi pilot.

### Aliran kandidat dalam hybrid

ACO menghasilkan `P`; GA menghasilkan atau mengubah `C_W`; keduanya dipasangkan menjadi `X=(P,C_W)`. Simulator mengevaluasi level gabungan tersebut. NSGA-II memakai dua objective minimisasi untuk memilih individu dan mempertahankan keragaman. Solusi nondominated masuk Pareto archive; lintasan pada archive tersebut menjadi sumber deposit pheromone ACO. Detail frekuensi konstruksi dan pairing perlu ditetapkan pada spesifikasi algoritma sebelum implementasi final.

Spawn interval **1 detik antar-musuh dalam batch** disetujui. Batch berikutnya mulai setelah semua musuh batch sebelumnya selesai di-spawn; tidak perlu menunggu mereka mati atau mencapai Base. Definisi timestamp tepat dan aturan transisi wave masih harus dibakukan.

## Tower, simulasi, dan objective

Strategi target tower baseline adalah **First Enemy on Path**. Heatmap dapat menghitung jumlah tower yang menjangkau sel dan weighted coverage berbobot DPS untuk memilih tata letak. Heatmap bukan pengganti simulasi combat.

Dua objective baseline (keduanya minimisasi):

1. Mendekati HP target Base: HP awal 100, target akhir 20; `f1 = |H_f − 20|`. Target 20 tercatat dalam rancangan tetapi perlu dikunci sebelum studi final.
2. Memaksimalkan tactical exposure path: exposure geometris sepanjang lintasan dinormalisasi terhadap panjang lintasan; `f2 = −E(P)`. Definisi diskret exposure, jarak/range, normalisasi, dan perlakuan Splash masih TBD.

Exposure adalah indikator geometris potensi cakupan, bukan damage aktual. Damage, musuh bocor, dan HP akhir dihitung simulator. Rumus dan arah objective harus sama pada semua algoritma dan implementasi.

## Arsitektur optimasi

- **ACO**: membangun path dari kandidat sel grid dengan koneksi segmen ortogonal valid.
- **GA**: mengubah batch musuh; crossover memperlakukan pasangan tipe-jumlah satu batch sebagai blok. Uniform crossover koordinat x/y path bukan operator utama.
- **NSGA-II**: nondominated sorting, crowding distance, tournament, dan elitism atas solusi gabungan.
- **Solusi**: satu individu mengandung path dan seluruh komposisi lima wave.
- **Pheromone**: evaporasi/deposit ACO menggunakan lintasan nondominated dari Pareto archive, bukan satu best path saja (**dikonfirmasi**).

Normalisasi deposit multiobjektif, subset/archive weighting, sinkronisasi ACO-GA, frekuensi konstruksi, serta ukuran archive masih TBD. Nilai α, β, ρ, Q, parameter GA dan NSGA-II juga belum final. Semua seed dan konfigurasi harus dicatat.

## Pipeline penelitian

1. Bekukan spesifikasi grid, tower, combat, spawn, batas path/batch, dan objective.
2. Pilih konfigurasi tower lewat kandidat + coverage heatmap; validasi dengan simulator dan bekukan.
3. Implementasikan simulator referensi Python; cocokkan perilaku dengan prototype HTML memakai kasus acuan.
4. Implementasikan hybrid, pembanding, archive, logging, dan metrik.
5. Jalankan pilot untuk menetapkan parameter provisional dan anggaran komputasi.
6. Jalankan eksperimen A–D dengan seed berulang dan konfigurasi tercatat.
7. Analisis kualitas Pareto, feasibility, runtime, variasi antar-seed, statistik yang dipreregistrasikan, dan interpretasi gameplay.
8. Ekspor konfigurasi, seed, log evaluasi/generasi, solusi Pareto, metrik, dan visualisasi yang dapat direproduksi.

### Flowchart penelitian

```mermaid
flowchart TD
    A[Formulasikan masalah dan keputusan] --> B[Bekukan konfigurasi lingkungan dan objective]
    B --> C[Pilih kandidat tower dengan coverage heatmap]
    C --> D[Validasi konfigurasi tower dengan simulator]
    D --> E[Implementasikan simulator Python dan prototype HTML]
    E --> F[Samakan aturan melalui kasus acuan]
    F --> G[Inisialisasi solusi gabungan: path P dan kromosom batch C_W]
    G --> H[ACO mengonstruksi lintasan dari kandidat grid valid]
    G --> I[GA mengubah gen batch: tipe dan jumlah]
    H --> J[Gabungkan menjadi individu X = (P, C_W)]
    I --> J
    J --> K[Simulasikan level dan hitung dua objective]
    K --> L[NSGA-II: ranking, crowding, dan seleksi]
    L --> M[Perbarui Pareto archive]
    M --> N[Deposit pheromone dari lintasan nondominated]
    N --> O{Budget evaluasi tercapai?}
    O -- Tidak --> H
    O -- Ya --> P[Jalankan eksperimen A-D dengan seed dan konfigurasi tercatat]
    P --> Q[Analisis metrik, statistik, dan karakteristik gameplay]
    Q --> R[Ekspor data, solusi Pareto, dan laporan yang dapat direproduksi]
```

Flowchart merangkum aliran konseptual. Urutan tepat ACO/GA, kuota kandidat per generasi, kriteria berhenti, serta detail update archive/pheromone masih mengikuti parameter dan TBD yang dicatat dalam dokumen.

## Pemisahan prototype dan eksperimen

Prototype HTML adalah demonstrasi interaktif untuk eksplorasi parameter, visualisasi, dan pemeriksaan perilaku simulator. Eksperimen ilmiah terkontrol dijalankan engine Python dengan seed dan logging reproduktif. Prototype tidak wajib menjalankan seluruh studi A–D. Keduanya mengikuti aturan domain yang sama; Python menjadi acuan evaluasi penelitian.

## Item yang harus ditutup

`K_min/K_max`; aturan path berulang/berpotongan/repair; koordinat serta statistik tower; batas count batch/wave dan repair; waktu transisi batch dan wave; kondisi akhir simulasi; rumus exposure; parameter algoritma; budget, seed, metrik referensi, dan uji statistik. Keputusan terbuka ini tidak boleh diasumsikan final.
