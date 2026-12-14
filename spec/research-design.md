# Rancangan Penelitian Tower Defense

> Acuan masalah, metode, dan pipeline. Rincian eksperimen ada di `experiments.md`; spesifikasi implementasi ada di `system-spec.md`.

## Status informasi

- **Dikonfirmasi**: secara eksplisit disetujui dalam percakapan.
- **Baseline percakapan**: rancangan tercatat tetapi angka/metode belum seluruhnya disahkan.
- **Rekomendasi pilot**: nilai awal untuk diuji, bukan parameter optimal.
- **TBD**: harus diputuskan sebelum implementasi/studi terkait; jangan ditebak.

## Tujuan dan metode

Penelitian mengoptimalkan rancangan level Tower Defense, terutama lintasan musuh dan komposisi wave/batch, dengan **loose hybridization ACO–GA–NSGA-II**. ACO mengonstruksi lintasan, GA mengoptimalkan komposisi musuh, dan NSGA-II menyeleksi solusi gabungan berdasarkan dua objective. Posisi tower ditetapkan sebelum optimasi dan dibekukan.

Pertanyaan penelitian: (1) bagaimana performa hybrid dibanding algoritma utama pembanding; (2) kontribusi komponen ACO, GA, NSGA-II; (3) pengaruh parameter; (4) kualitas, keragaman, dan karakteristik gameplay solusi Pareto. Protokol statistik pilot direkomendasikan di `experiments.md`; ambang keberhasilan konfirmatori tetap perlu ditetapkan.

## Model lingkungan

| Unsur            | Ketentuan                                                          | Status                                               |
| ---------------- | ------------------------------------------------------------------ | ---------------------------------------------------- |
| Arena            | Grid 15 × 15, indeks 0–14                                          | Baseline percakapan                                  |
| Spawn/Base       | S=(0,7), G=(14,7)                                                  | Dikonfirmasi                                         |
| Region           | 3 × 3 macro-region, tiap region 5 × 5                              | Baseline; membantu mengorganisasi/membatasi kandidat |
| Tower            | 9 total: Basic ×3, Sniper ×3, Splash ×3                            | Dikonfirmasi (komposisi terbaru)                     |
| Penempatan tower | Coverage heatmap untuk memilih kandidat, kemudian posisi dibekukan | Pendekatan dikonfirmasi; koordinat final TBD         |
| Tower per region | Region boleh kosong; tidak diwajibkan satu tower per region        | Dikonfirmasi                                         |
| Wave             | 5 wave, 3 slot batch per wave                                      | Baseline percakapan                                  |
| Tipe musuh       | Basic (B), Fast (F), Tank (T)                                      | Baseline percakapan                                  |

Baseline atribut musuh pilot: Basic HP 100, speed 1.0, Base damage 1; Fast HP 60, speed 1.8, damage 1; Tank HP 200 (**dikonfirmasi**), speed 0.6, damage 3. Statistik tower dan aturan simulator awal lainnya ditetapkan secara provisional di `experiments.md`; koordinat layout final ditentukan pengguna melalui heatmap.

## Representasi path dan batch

Path berbentuk `[S,W1,...,WK,G]`, dengan 1–12 waypoint internal sebagai batas rekomendasi pilot. Setiap segmen harus ortogonal dan valid. ACO memilih kandidat waypoint langsung dari grid; ia tidak memilih urutan region makro terlebih dahulu. Region 3 × 3 berfungsi sebagai pembatas/pengorganisasi kandidat. Sel tower tidak boleh dilalui dan path tidak mengulang sel pada preset pilot. Path wajib melewati sedikitnya dua sel unik dalam range masing-masing tower (**dikonfirmasi**); satu sel dapat memenuhi kuota lebih dari satu tower. ACO mencatat counter cakupan per tower dan hanya menerima Base sebagai terminal jika seluruh counter mencapai dua. Path buntu atau tidak memenuhi kuota cakupan ditolak/dikonstruksi ulang; layout tower harus lolos uji bahwa path yang memenuhi constraint tersedia.

Setiap batch adalah pasangan `(tipe,jumlah)`. Tiga slot tersedia per wave dan batch kosong diperbolehkan (`count=0`, tipe diabaikan). Kromosom baseline: 5 × 3 pasangan atau 30 nilai primitif. Batas rekomendasi pilot: 0–10 per batch, 1–20 per wave, dan 25–100 total musuh per level; aturan repair deterministik berlaku atas seluruh constraint secara bersamaan. Preset pilot lengkap dan status tiap nilai ada di `experiments.md`.

## Struktur kromosom dan solusi gabungan

Satu kandidat level (individu) menggabungkan dua representasi keputusan:

`X = (P, C_W)`

- `P` adalah lintasan yang dikonstruksi ACO, bukan kromosom yang diubah oleh crossover GA.
- `C_W` adalah kromosom wave/batch yang dioptimalkan GA.

### Representasi lintasan ACO

Lintasan ditulis sebagai urutan koordinat:

`P = [S, W1, W2, ..., WK, G]`

`S=(0,7)` dan `G=(14,7)` tetap. `W1...WK` adalah waypoint internal dengan batas pilot `1≤K≤12`. ACO memilih waypoint dari kandidat sel grid dan hanya menerima koneksi ortogonal yang valid. Titik belok lintasan konstruksi menjadi waypoint path. Karena ACO yang membangun representasi ini, crossover uniform pada gen koordinat bukan operator utama.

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

Contoh ini menjelaskan encoding, bukan parameter skenario final. Crossover GA memilih blok batch utuh agar tipe dan jumlah tidak terpisah. Mutasi tipe mengganti kategori musuh; mutasi jumlah memilih delta integer ±1 hingga ±3. Constraint pilot dan repair deterministik dirinci di `experiments.md` dan tetap provisional.

### Aliran kandidat dalam hybrid

ACO menghasilkan `P`; GA menghasilkan atau mengubah `C_W`; keduanya dipasangkan satu-ke-satu setelah seeded shuffle menjadi `X=(P,C_W)` pada preset pilot. Simulator mengevaluasi level gabungan tersebut. NSGA-II memakai dua objective minimisasi untuk memilih individu dan mempertahankan keragaman. Solusi nondominated masuk Pareto archive; lintasan pada archive tersebut menjadi sumber deposit pheromone ACO. Ukuran dan pairing pilot tercatat di `experiments.md`.

Spawn interval **1 detik antar-musuh dalam batch** disetujui. Batch berikutnya mulai **1 detik setelah** musuh terakhir batch sebelumnya selesai di-spawn; tidak perlu menunggu musuh mati atau mencapai Base. Transisi wave tetap mengikuti aturan pilot terpisah.

## Tower, simulasi, dan objective

Strategi target tower baseline adalah **First Enemy on Path**. Range yang dikonfirmasi ialah Basic 2, Sniper 5, dan Splash 1 sel. Atribut serangan awal yang masih provisional: Basic damage 10/1 shot per detik; Sniper damage 30/0,5 shot per detik; Splash damage 8/0,8 shot per detik/radius 1. Heatmap menghitung jumlah tower yang menjangkau sel dan total DPS; rekomendasi tata letak menggunakan greedy marginal coverage yang dapat diedit. Heatmap bukan pengganti simulasi combat. Koordinat layout dibekukan per campaign.

Dua objective baseline (keduanya minimisasi):

1. Mendekati HP target Base: HP awal 100, target akhir baseline 20; `f1 = |H_f − 20|`. Nilai target 20 digunakan dalam pilot dan dikunci per konfigurasi run.
2. Memaksimalkan tactical exposure path: rekomendasi pilot mendiskretisasi path ke pusat sel unik, memakai jarak Euclidean inklusif ke range tower, menjumlahkan DPS tower yang mencakup sel, lalu membagi dengan panjang Manhattan lintasan; `f2 = −E(P)`. Splash memakai DPS dasar tanpa mengasumsikan jumlah musuh. Rumus lengkap di `experiments.md`; seluruh angka dan konvensi itu tetap provisional.

Exposure adalah indikator geometris potensi cakupan, bukan damage aktual. Preset pilot merata-ratakan DPS tower pada sel path unik setelah Spawn dan memakai panjang Manhattan sebagai penyebut. Damage, musuh bocor, dan HP akhir dihitung simulator. Rumus dan arah objective harus sama pada semua algoritma dan implementasi.

## Arsitektur optimasi

- **ACO**: membangun path dari kandidat sel grid dengan koneksi segmen ortogonal valid.
- **GA**: mengubah batch musuh; crossover memperlakukan pasangan tipe-jumlah satu batch sebagai blok. Uniform crossover koordinat x/y path bukan operator utama.
- **NSGA-II**: nondominated sorting, crowding distance, tournament, dan elitism atas solusi gabungan.
- **Solusi**: satu individu mengandung path dan seluruh komposisi lima wave.
- **Pheromone**: evaporasi/deposit ACO menggunakan lintasan nondominated dari Pareto archive, bukan satu best path saja (**dikonfirmasi**).

Preset awal: populasi 30, 30 offspring/generasi, 50 generasi, tiga seed pilot, budget maksimum 1.530 evaluasi/run; ACO membangun satu path per semut dan path dipasangkan dengan komposisi offspring setelah seeded shuffle. Preset ACO `α=1, β=2, ρ=0,2, Q=1`, pheromone awal 1, archive maksimum 100; GA memakai crossover 0,8 dan mutasi tipe/count 0,1. Semua adalah rekomendasi pilot, bukan parameter optimal. Rincian dan sensitivitas ada di `experiments.md`.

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
    F --> G[Inisialisasi pheromone dan populasi awal]
    G --> H[ACO membangun path awal; komposisi feasible dibuat]
    H --> I[Pasangkan kandidat X = (P, C_W)]
    I --> J{Constraint valid?}
    J -- Tidak --> K[Repair terbatas atau reject/regenerate]
    K --> J
    J -- Ya --> L[Simulasi dan hitung f1 serta f2]
    L --> M[NSGA-II: ranking, crowding, dan seleksi survivor]
    M --> N[Update Pareto archive dan pheromone]
    N --> O{Budget evaluasi tercapai?}
    O -- Tidak --> P[GA seleksi parent, crossover, mutasi; ACO konstruksi path baru]
    P --> I
    O -- Ya --> Q[Jalankan eksperimen A-D dengan seed dan konfigurasi tercatat]
    Q --> R[Analisis metrik, statistik, dan karakteristik gameplay]
    R --> S[Ekspor data, solusi Pareto, dan laporan yang dapat direproduksi]
```

Flowchart merangkum aliran penelitian. Nilai pilot untuk urutan generasi, pairing, kuota, stop budget, dan update archive/pheromone sudah dicantumkan di `experiments.md`; statusnya provisional sampai ditinjau setelah pilot.

## Pemisahan prototype dan eksperimen

Prototype HTML adalah demonstrasi interaktif untuk eksplorasi parameter, visualisasi, dan pemeriksaan perilaku simulator. Eksperimen ilmiah terkontrol dijalankan engine Python dengan seed dan logging reproduktif. Prototype tidak wajib menjalankan seluruh studi A–D. Keduanya mengikuti aturan domain yang sama; Python menjadi acuan evaluasi penelitian.

## Item yang harus ditutup

Keputusan konfigurasi yang masih perlu dibuat setelah pilot: koordinat final layout tower yang lolos constraint coverage; penerimaan atau perubahan nilai provisional berdasarkan hasil pilot; jumlah seed dan budget studi konfirmatori; serta kelayakan pembanding/ablation dan protokol statistik. Constraint minimum dua sel path dalam range setiap tower telah dikonfirmasi. Semua preset awal yang operasional tercatat di `experiments.md` dan tidak boleh dikutip sebagai hasil tuning.
