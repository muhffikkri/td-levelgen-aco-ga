# Optimasi Multiobjektif Lintasan dan Komposisi Wave pada Tower Defense dengan Hybrid ACO–GA–NSGA-II

> **Status dokumen:** draf laporan dengan hasil pilot. Bab 1–3 memuat rancangan penelitian. Bab 4–5 memuat hasil eksperimen pilot pada preset `pilot-v0.1` (seed 42, budget 1530 evaluasi/run, config fingerprint `25f48c19c11a236c`). Hasil ini bersifat deskriptif; protokol inferensial (jumlah seed konfirmatori, uji statistik, effect size, koreksi multiple comparison) masih **[TBD]**.

## Catatan status informasi

1. **Dikonfirmasi**: disetujui dalam perancangan, termasuk grid/endpoints, spawn interval, batch kosong, pemilihan kandidat waypoint ACO, dan deposit pheromone dari lintasan nondominated.
2. **Baseline rancangan**: tercatat dalam percakapan, tetapi perlu dikunci untuk studi utama.
3. **Rekomendasi pilot**: calon nilai untuk diuji, bukan keputusan optimal.
4. **TBD**: belum diputuskan dan tidak boleh ditulis sebagai fakta final (termasuk protokol inferensial/konfirmatori).

---

# BAB 1 PENDAHULUAN

## 1.1 Latar Belakang

Perancangan permainan video mencakup pembuatan level dan konten yang harus memenuhi aturan permainan sekaligus memberi variasi pengalaman kepada pemain. Ketika jumlah konten bertambah, pembuatan secara manual dapat menjadi beban waktu dan tenaga. Procedural Content Generation (PCG) menawarkan cara untuk mengotomatisasi atau membantu pembuatan konten permainan, termasuk level dan peta (Hendrikx et al., 2013). PCG berbasis pencarian menggunakan algoritma optimasi untuk mengeksplorasi kandidat konten berdasarkan representasi dan ukuran kualitas tertentu (Togelius et al., 2011).

Dalam permainan Tower Defense, pemain menempatkan tower untuk menghadang musuh yang bergerak melalui lintasan menuju base. Permainan biasanya menyajikan musuh dalam wave; karakteristik musuh, jumlah, urutan kedatangan, lintasan, serta jangkauan dan kemampuan tower bersama-sama menentukan tekanan terhadap pertahanan. Karena itu, rancangan level mencakup beberapa unsur yang saling berpengaruh. Penelitian PCG Tower Defense terdahulu telah menggabungkan pembangkitan lintasan dan urutan monster dengan pencarian dan Genetic Algorithm (GA) (Du et al., 2019), sedangkan penelitian lain mengevaluasi algoritma evolusioner untuk membentuk wave musuh (Wattanapornprom et al., 2024).

Meskipun generasi otomatis Tower Defense telah diteliti, representasi, sasaran optimasi, dan metode evaluasi berbeda antarpenelitian. Evaluasi PCG juga menantang karena level perlu memenuhi persyaratan fungsional dan kualitas, sedangkan metrik dan pembandingan yang digunakan beragam (Withington et al., 2024). Dalam rancangan ini, lintasan dan komposisi wave diperlakukan sebagai bagian dari satu konfigurasi level. Kualitasnya dinilai melalui dua sasaran: kedekatan HP akhir base terhadap target dan tactical exposure lintasan. Karena itu, perlu dianalisis performa tiap komponen dan kontribusinya ketika digabungkan.

Penelitian ini mengusulkan loose hybridization ACO–GA–NSGA-II: Ant Colony Optimization (ACO) mengonstruksi lintasan dari kandidat waypoint grid dengan koneksi ortogonal valid, GA mengoptimalkan tipe dan jumlah musuh dalam batch, dan NSGA-II menyeleksi solusi gabungan berdasarkan dua objective. Pheromone ACO diperbarui menggunakan lintasan nondominated dari Pareto archive. Konfigurasi tower ditetapkan sebelum optimasi melalui analisis coverage heatmap dan dibekukan selama eksperimen.

Penelitian bertujuan mengimplementasikan dan mengevaluasi metode tersebut dalam eksperimen komputasional terkontrol. Evaluasi mencakup perbandingan dengan algoritma lain yang sesuai, ablation study untuk mengukur kontribusi komponen, sensitivitas parameter, serta karakteristik solusi Pareto. Klaim peningkatan dan pembeda penelitian akan ditarik berdasarkan hasil eksperimen dan telaah pustaka yang lengkap.

## 1.2 Rumusan Masalah

Berdasarkan latar belakang tersebut, rumusan masalah penelitian ini dirumuskan sebagai berikut:

1. Bagaimana kinerja ACO dalam konstruksi lintasan, GA dalam optimasi komposisi wave, dan NSGA-II dalam seleksi multiobjektif ketika dievaluasi sesuai peran masing-masing serta sebagai metode hybrid?
2. Bagaimana kinerja metode hybrid dibandingkan dengan algoritma lain yang sesuai?
3. Bagaimana kontribusi ACO, GA, dan NSGA-II terhadap kinerja hybrid berdasarkan ablation study?
4. Bagaimana pengaruh perubahan parameter terhadap kinerja metode dan karakteristik trade-off solusi Pareto?

## 1.3 Tujuan Penelitian

Berdasarkan rumusan masalah tersebut, tujuan penelitian ini adalah:

1. Mengimplementasikan dan mengevaluasi ACO untuk konstruksi lintasan, GA untuk optimasi komposisi wave, serta NSGA-II untuk seleksi multiobjektif, baik sesuai peran masing-masing maupun sebagai metode hybrid.
2. Membandingkan kinerja metode hybrid dengan algoritma lain yang sesuai.
3. Mengukur kontribusi ACO, GA, dan NSGA-II terhadap kinerja hybrid melalui ablation study.
4. Menganalisis pengaruh parameter terhadap kinerja metode dan karakteristik trade-off solusi Pareto.

## 1.4 Manfaat Penelitian

Berdasarkan tujuan tersebut, manfaat penelitian ini dibagi menjadi manfaat teoretis dan manfaat praktis.

1. **Manfaat teoretis:** menambah kajian tentang optimasi multiobjektif pada PCG Tower Defense melalui analisis lintasan, komposisi batch musuh, hybridisasi algoritma, dan kontribusi komponennya.
2. **Manfaat praktis:** menyediakan metode dan artefak eksperimen yang dapat direproduksi untuk menghasilkan serta menganalisis alternatif konfigurasi level Tower Defense.

---

# BAB 2 TINJAUAN PUSTAKA

## 2.1 Procedural Content Generation pada Permainan Video

Procedural Content Generation (PCG) adalah pembuatan konten permainan secara algoritmik, baik sepenuhnya otomatis maupun dengan kendali atau masukan terbatas dari manusia. Konten yang dapat dihasilkan mencakup level, peta, objek, karakter, aturan, dan narasi; pendekatannya antara lain konstruktif, berbasis aturan, berbasis pencarian, dan berbasis pembelajaran. Search-based PCG merumuskan konten sebagai kandidat dalam ruang pencarian dan memakai fungsi evaluasi untuk mengarahkan pencarian pada keluaran yang memenuhi kualitas atau batasan tertentu (Hendrikx et al., 2013; Togelius et al., 2011).

## 2.2 Permainan Video Tower Defense

Tower Defense adalah genre strategi ketika pemain menempatkan atau meningkatkan tower untuk mengalahkan musuh sebelum musuh mencapai base. Musuh bergerak dari titik masuk melalui lintasan, umumnya datang dalam beberapa wave, dan dapat berbeda dari sisi daya tahan, kecepatan, atau dampak terhadap base. Kinerja pertahanan dipengaruhi hubungan spasial antara lintasan dan jangkauan tower serta hubungan temporal antara komposisi, jumlah, dan urutan kemunculan musuh.

Generasi level Tower Defense telah dikaji dalam beberapa bentuk. Du et al. (2019) membahas pembangkitan lintasan dan urutan monster, dengan pencarian untuk path serta GA untuk urutan musuh. Wattanapornprom et al. (2024) membahas GA dan Customized Estimation of Distribution Algorithm untuk merancang wave musuh, dengan evaluasi yang mencakup tekanan serangan terhadap base dan jarak tempuh.

## 2.3 Genetic Algorithm

Genetic Algorithm (GA) adalah metode optimasi berbasis populasi yang merepresentasikan kandidat solusi sebagai kromosom dan membentuk generasi baru melalui seleksi, crossover, serta mutasi. Seleksi menentukan kandidat parent, crossover menggabungkan bagian kromosom, dan mutasi memberi variasi pada gen. Encoding perlu mempertahankan struktur keputusan agar operator menghasilkan kandidat bermakna (Holland, 1992).

## 2.4 Ant Colony Optimization

Ant Colony Optimization (ACO) adalah metaheuristik konstruktif yang mengambil inspirasi dari perilaku koloni semut dalam pencarian jalur. Agen membangun solusi secara bertahap dengan pilihan yang dipandu pheromone sebagai jejak pengalaman pencarian serta heuristic sebagai daya tarik lokal. Setelah solusi dievaluasi, pheromone menguap dan diperkuat pada komponen solusi yang dipilih untuk memandu pencarian selanjutnya (Dorigo et al., 1996). Secara umum, probabilitas memilih koneksi dari simpul i ke j oleh agen k dapat dirumuskan sebagai:

\[
p*{ij}^{(k)} =
\frac{[\tau*{ij}]^{\alpha}[\eta_{ij}]^{\beta}}
{\sum*{l\in N_i^{(k)}}[\tau*{il}]^{\alpha}[\eta_{il}]^{\beta}},
\]

dengan \(\tau*{ij}\) sebagai pheromone, \(\eta*{ij}\) sebagai heuristic, \(\alpha\) dan \(\beta\) sebagai bobot pengaruh, serta \(N_i^{(k)}\) sebagai himpunan kandidat yang tersedia bagi agen. Pembaruan pheromone umum dinyatakan sebagai:

\[
\tau*{ij}(t+1)=(1-\rho)\tau*{ij}(t)+\Delta\tau\_{ij}(t),
\]

dengan \(\rho\) sebagai laju evaporasi dan \(\Delta\tau\_{ij}\) sebagai deposit. ACO dapat digunakan untuk konstruksi solusi jalur pada graf kandidat.

## 2.5 Optimasi Multiobjektif dan NSGA-II

Optimasi multiobjektif menangani dua atau lebih fungsi tujuan yang dapat saling bertentangan. Untuk masalah minimisasi, solusi \(x\) mendominasi solusi \(y\) jika tidak lebih buruk pada seluruh objective dan lebih baik pada setidaknya satu objective:

\[
x\prec y \iff
\left(\forall m,\ f_m(x)\leq f_m(y)\right)
\land
\left(\exists m,\ f_m(x)<f_m(y)\right).
\]

Solusi yang tidak didominasi oleh solusi lain disebut nondominated; kumpulannya mengaproksimasi Pareto front dan merepresentasikan trade-off antarobjective. Nondominated sorting mengelompokkan solusi menurut tingkat dominasi untuk mempertahankan beberapa alternatif Pareto (Srinivas & Deb, 1994).

NSGA-II menggabungkan fast nondominated sorting, elitism, dan crowding distance untuk mendorong konvergensi sekaligus menjaga keragaman populasi (Deb et al., 2002). Dalam binary tournament dengan crowded-comparison, solusi dengan rank lebih rendah diprioritaskan; jika rank sama, solusi dengan crowding distance lebih tinggi dipilih.

## 2.6 Metrik Evaluasi Multiobjektif

Hypervolume (HV) mengukur volume ruang objective yang dicakup solusi terhadap reference point. Inverted Generational Distance (IGD) dan Generational Distance (GD) mengukur jarak antara himpunan solusi dengan himpunan referensi dari arah yang berbeda, sedangkan spread atau spacing menggambarkan sebaran solusi. Metrik harus dibaca bersama reference point/front, arah objective, dan skala yang dinyatakan secara eksplisit. Evaluasi kualitas himpunan Pareto memerlukan indikator serta prosedur pembandingan yang jelas (Zitzler et al., 2003).

---

# BAB 3 METODE PENELITIAN

## 3.1 Rancangan penelitian

Penelitian menggunakan eksperimen komputasional kuantitatif. Simulator dan engine optimasi menjalankan eksperimen terkontrol. Konfigurasi environment dibekukan, seed dicatat, kandidat dievaluasi oleh simulator yang sama, dan hasil tiap run disimpan.

### Pipeline keseluruhan

```mermaid
flowchart TD
    A[Formulasikan masalah dan telaah pustaka] --> C[Bekukan environment, tower, aturan combat, objective]
    C --> D[Pilih konfigurasi tower dengan coverage heatmap]
    D --> E[Implementasikan simulator dan engine optimasi]
    E --> F[Verifikasi aturan dengan kasus acuan]
    F --> G[Inisialisasi pheromone dan populasi awal]
    G --> H[Bentuk populasi awal: ACO membangun path dan komposisi feasible dibuat]
    H --> I[Gabungkan kandidat X = (P, C_W)]
    I --> J{Kandidat memenuhi constraint?}
    J -- Tidak --> K[Repair terbatas atau reject dan regenerate]
    K --> J
    J -- Ya --> L[Simulasikan kandidat final]
    L --> M[Hitung objective f1 dan f2 dari kandidat yang sama]
    M --> N[NSGA-II: ranking, crowding, parent selection, survival]
    N --> O[Update Pareto archive]
    O --> P[Update pheromone dari path nondominated]
    P --> Q{Budget evaluasi tercapai?}
    Q -- Tidak --> R[Bentuk offspring: ACO konstruksi path; GA seleksi parent, crossover, mutasi]
    R --> I
    Q -- Ya --> S[Eksperimen A: perbandingan]
    S --> T[Eksperimen B: ablation]
    T --> U[Eksperimen C: sensitivitas]
    U --> V[Eksperimen D: karakteristik Pareto]
    V --> W[Analisis, visualisasi, dan laporan]
```

Flowchart menunjukkan pipeline konseptual. Repair hanya menangani kelayakan constraint dan tidak mengoptimalkan kesulitan. Jika repair mengubah kandidat, objective belum berlaku sampai kandidat hasil repair disimulasikan. Nilai pilot untuk frekuensi konstruksi ACO, pairing, jumlah run, parameter, reference point, dan aturan berhenti tercantum di `experiments.md`; semuanya ditinjau sebelum studi konfirmatori.

## 3.2 Lingkungan dan Konfigurasi

Konfigurasi arena, tower, komposisi wave, dan atribut musuh dirangkum pada Tabel 3.1–3.4. Nilai yang belum final tetap ditandai sebagai baseline provisional atau rekomendasi pilot.

**Tabel 3.1. Arena dan lintasan**

| Komponen          | Rancangan                                                 | Status                 |
| ----------------- | --------------------------------------------------------- | ---------------------- |
| Grid              | 15 × 15 sel, koordinat 0–14                               | Baseline               |
| Spawn             | (0,7)                                                     | Dikonfirmasi           |
| Base              | (14,7)                                                    | Dikonfirmasi           |
| Pembagian region  | 3 × 3 macro-region, masing-masing 5 × 5                   | Baseline               |
| Waypoint internal | 1–12 waypoint; path tidak mengulang sel pada preset pilot | Rekomendasi pilot v0.1 |
| Bentuk segmen     | Ortogonal dan valid                                       | Dikonfirmasi           |

Tabel 3.1 menetapkan ukuran grid dan titik awal serta akhir lintasan. Grid dibagi secara konseptual menjadi sembilan macro-region berukuran 5 × 5 untuk mengelompokkan kandidat sel; ACO tetap memilih waypoint dari kandidat sel grid secara langsung, bukan memilih urutan region. Path terdiri atas Spawn, 1–12 waypoint internal, dan Base pada preset pilot. Setiap segmen antar titik berurutan harus ortogonal, yakni hanya berubah pada koordinat horizontal atau vertikal, serta tidak melewati sel tower. Titik belok lintasan menjadi waypoint, dan path tidak mengunjungi sel yang sama dua kali pada preset pilot.

Skema penempatan tower dilakukan sebelum proses optimasi path dan komposisi. Sistem menyarankan sembilan posisi—tiga Basic, tiga Sniper, dan tiga Splash—dengan greedy marginal coverage berdasarkan heatmap jumlah tower dan weighted DPS; pengguna dapat menggeser atau mengganti posisi. Tidak diwajibkan satu tower pada setiap region. Heatmap menggambarkan jangkauan layout tower terhadap peta dan tidak berubah mengikuti path. Sebelum layout dibekukan, validator harus menemukan path feasible yang melewati sekurangnya dua sel unik dalam range setiap tower; sel yang berada dalam range beberapa tower dapat memenuhi kuota masing-masing. Layout yang telah lolos validasi dibekukan selama satu campaign.

**Tabel 3.2. Komposisi tower**

| Tipe tower | Jumlah | Posisi                                   | Parameter serangan                                                       |
| ---------- | -----: | ---------------------------------------- | ------------------------------------------------------------------------ |
| Basic      |      3 | Dipilih sebelum optimasi, lalu dibekukan | Range 2 (dikonfirmasi); damage 10; 1 shot/detik (provisional)            |
| Sniper     |      3 | Dipilih sebelum optimasi, lalu dibekukan | Range 5 (dikonfirmasi); damage 30; 0,5 shot/detik (provisional)          |
| Splash     |      3 | Dipilih sebelum optimasi, lalu dibekukan | Range 1 (dikonfirmasi); damage 8; 0,8 shot/detik; radius 1 (provisional) |

Tabel 3.2 merangkum jumlah dan statistik serangan awal yang digunakan untuk ketiga tipe tower. Range Basic 2, Sniper 5, dan Splash 1 sel telah dikonfirmasi; damage, fire rate, dan radius Splash merupakan rekomendasi provisional untuk pilot. Koordinat tower ditentukan pada tahap heatmap, divalidasi terhadap constraint lintasan, lalu dibekukan. Dalam simulasi, targeting baseline menggunakan First Enemy on Path.

**Tabel 3.3. Rancangan komposisi wave dan batch**

| Parameter                        | Rancangan                                       | Status                                          |
| -------------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| Jumlah wave                      | 5                                               | Baseline                                        |
| Slot batch per wave              | 3; batch kosong diperbolehkan                   | Dikonfirmasi                                    |
| Batas jumlah musuh               | 0–10 per batch; 1–20 per wave; 25–100 per level | Rekomendasi pilot; constraints berlaku serentak |
| Interval antar-musuh dalam batch | 1 detik                                         | Dikonfirmasi                                    |
| Tipe musuh                       | Basic (B), Fast (F), Tank (T)                   | Baseline                                        |

Tabel 3.3 menjelaskan struktur level sebagai lima wave, masing-masing memiliki tiga slot batch. Batch kosong diperbolehkan, sedangkan jumlah musuh harus mematuhi batas per batch, per wave, dan total level secara bersamaan. Interval spawn antar-musuh dalam batch adalah satu detik; batch berikutnya dimulai satu detik setelah musuh terakhir batch sebelumnya selesai di-spawn. Batas jumlah merupakan rekomendasi pilot, sementara interval dan jeda antarbatches telah dikonfirmasi.

**Tabel 3.4. Atribut tipe musuh**

| Tipe  |  HP | Kecepatan | Damage ke Base | Status atribut                            |
| ----- | --: | --------: | -------------: | ----------------------------------------- |
| Basic | 100 |       1,0 |              1 | Baseline provisional                      |
| Fast  |  60 |       1,8 |              1 | Baseline provisional                      |
| Tank  | 200 |       0,6 |              3 | HP dikonfirmasi; atribut lain provisional |

Tabel 3.4 memuat atribut yang menentukan ketahanan dan tekanan setiap tipe musuh terhadap Base. Nilai HP, kecepatan, dan damage ke Base bersifat provisional untuk pilot; atribut tersebut disimpan dalam konfigurasi agar dapat diubah tanpa mengubah struktur kromosom. Setiap gen batch tetap berupa pasangan tipe dan jumlah, termasuk jumlah nol untuk slot kosong.

## 3.3 Representasi solusi dan struktur kromosom

### Path

`P=[S,W1,...,WK,G]`, dengan endpoint tetap dan batas pilot `1 ≤ K ≤ 12`. ACO memilih sel kandidat grid secara langsung. Segmen harus ortogonal dan valid, tidak melewati sel tower; sel path tidak diulang pada pilot. Path wajib melewati sekurangnya dua sel unik dalam range masing-masing tower (**dikonfirmasi**); satu sel dapat memenuhi kuota beberapa tower sekaligus. ACO mencatat counter tiap tower dan hanya menerima Base sebagai terminal jika semua counter mencapai dua. Path buntu atau yang gagal memenuhi kuota ditolak/dikonstruksi ulang; layout tower harus lebih dahulu lolos validasi kelayakan path.

Secara formal, path ditulis sebagai:

\[
P=[S,W_1,W_2,\ldots,W_K,G],\qquad K*{\min}\leq K\leq K*{\max}.
\]

Untuk titik berurutan \(A=(x_a,y_a)\) dan \(B=(x_b,y_b)\), koneksi ortogonal memenuhi:

\[
x_a=x_b\quad\lor\quad y_a=y_b.
\]

Panjang lintasan dihitung menggunakan jarak Manhattan:

\[
L(P)=\sum*{r=0}^{K}\left(|x*{r+1}-x*r|+|y*{r+1}-y_r|\right),
\]

dengan \(W*0=S\) dan \(W*{K+1}=G\).

### Kromosom wave/batch

`B[k,j]=(T[k,j],N[k,j])`, dengan `k=1..5`, `j=1..3`, tipe `T∈{B,F,T}`, jumlah integer `N≥0`; `N=0` menyatakan slot kosong. Kromosom lengkap memiliki 15 blok atau 30 nilai primitif. Contoh ilustratif: `W1=[(B,5),(B,3),(B,5)]`. Ini menunjukkan beberapa batch sejenis dapat tetap memiliki jumlah berbeda; bukan nilai skenario final.

Representasi lengkap sebagai blok dan gen primitif adalah:

\[
C*W=[B*{1,1},B*{1,2},B*{1,3},\ldots,B*{5,1},B*{5,2},B*{5,3}],
\qquad B*{k,j}=(T*{k,j},N*{k,j}).
\]

\[
C*W=[T*{1,1},N*{1,1},T*{1,2},N*{1,2},\ldots,T*{5,3},N\_{5,3}],
\qquad |C_W|=5\times3\times2=30.
\]

Gen tipe bersifat kategorikal, sedangkan gen jumlah bersifat integer. Constraint count dan repair ditetapkan sebelum eksperimen utama.

Crossover uniform dilakukan pada level blok batch untuk menjaga tipe dan jumlah tetap berpasangan. Mutasi tipe dan count dilakukan pada gen terkait. Constraint dan repair deterministik mengikuti preset pilot di `experiments.md`; nilai tersebut tetap provisional.

### Solusi gabungan

`X=(P,C_W)` memuat path dan seluruh kromosom lima wave. ACO dan GA memodifikasi bagian representasi yang berbeda; NSGA-II menyeleksi kandidat level gabungan.

## 3.4 Mekanisme spawn dan simulasi

Interval spawn adalah **1 detik antar-musuh dalam batch**. Batch berikutnya mulai **1 detik setelah** seluruh musuh batch terdahulu selesai di-spawn, tanpa menunggu musuh sebelumnya mati atau tiba di Base (**dikonfirmasi**). Slot kosong dilewati. Wave baru mulai 5 detik setelah semua musuh wave sebelumnya selesai di-spawn. Fixed timestep 0,1 detik, urutan event: spawn, targeting/serangan, damage, gerak, lalu leak. Simulasi berakhir setelah semua musuh terselesaikan, HP Base mencapai 0, atau 600 detik; timeout dicatat beserta musuh unresolved. Selain interval dan ketentuan batch berikut, nilai ini provisional.

Jika \(t^{complete}\_{k,j}\) adalah saat seluruh musuh batch ke-j pada wave ke-k selesai di-spawn, maka:

\[
t^{start}_{k,j+1}=t^{complete}_{k,j},\qquad \Delta t\_{spawn}=1\text{ detik}.
\]

Persamaan ini menyatakan urutan event; aturan timestamp/tick yang mengimplementasikan saat penyelesaian spawn tetap harus dibakukan.

Musuh bergerak kontinu mengikuti path dengan kecepatan tipenya. Tower menggunakan aturan targeting baseline First Enemy on Path; jarak serang Euclidean dari pusat sel dan proyektil instan pada preset pilot. HP Base awal 100 dan HP minimum 0; target objective baseline 20. Semua parameter combat yang belum dikonfirmasi harus dibekukan melalui versi konfigurasi sebelum run.

## 3.5 Objective penelitian

Kedua objective diperlakukan sebagai minimisasi. Objective pertama mengukur deviasi HP akhir Base dari target baseline 20:

\[
f*1(X)=|H_f(X)-H*{target}|,\qquad H\_{target}=20.
\]

Objective kedua memaksimalkan tactical exposure melalui minimisasi nilai negatifnya:

\[
f_2(X)=-E(P).
\]

Formulasi baseline exposure adalah:

\[
E(P)=\frac{1}{L(P)}
\sum*{s\in P,\,s\ne S}\sum*{q=1}^{9}
\mathbf{1}\!\left(d(s,T_q)\leq R_q\right)DPS_q,
\]

dengan \(T_q\) posisi tower ke-q, \(R_q\) jangkauan, dan \(DPS_q\) damage per second. Penjumlahan memakai pusat sel path unik setelah Spawn; `L(P)` adalah panjang Manhattan, sama dengan jumlah sel tersebut pada path tanpa pengulangan. Range Euclidean inklusif; Splash berkontribusi DPS dasar tanpa asumsi jumlah musuh. Exposure geometris mengukur potensi coverage, bukan damage aktual; damage dan kebocoran dicatat oleh simulator. Rincian preset dan status provisional tercantum dalam `experiments.md`.

## 3.6 Algoritma dan operator

### ACO

Semut membangun path dari Spawn melalui kandidat waypoint grid yang dapat dihubungkan dengan segmen ortogonal valid, sambil memperbarui counter sel dalam range setiap tower. Sel path yang berada dalam beberapa range dapat menambah counter semua tower tersebut; Base hanya diterima setelah setiap counter mencapai dua. Probabilitas transisi mengikuti bentuk umum `p(i→j) ∝ τ(i,j)^α η(i,j)^β` pada kandidat feasible. Preset pilot `α=1`, `β=2`, `η=1/(1+d_M(j,G))`, `τ0=1`, dan `ρ=0,2`. **Deposit menggunakan seluruh path feasible nondominated Pareto archive**, dengan archive maksimum 100 dan `Q=1`; konfigurasi pilot membagi deposit tiap path dengan ukuran archive dan membatasi pheromone `[10^-6,10]`. Nilai ini provisional.

Untuk archive \(A_t\), deposit pada koneksi \((i,j)\) dapat ditulis:

\[
\Delta\tau*{ij}(t)=
\sum*{P\in A_t}\frac{Q(P)}{|A_t|}\,\mathbf{1}\big[(i,j)\in P\big],
\]

dengan \(Q(P)=1\) pada preset pilot dan \(A_t\) adalah seluruh path feasible nondominated pada archive, maksimum 100. Pheromone dibatasi pada `[10^-6,10]`; parameter ini provisional.

### GA

GA melakukan uniform crossover level batch dan mutasi tipe/count. Preset pilot memakai crossover 0,8, mutasi tipe 0,1, dan mutasi count 0,1 per blok; mutasi count memilih delta integer dari −3 hingga +3 selain nol. Binary tournament untuk parent selection memakai rank nondominated lebih rendah; bila rank sama, crowding distance lebih tinggi dipilih. Aturan crowded-comparison dapat dinyatakan sebagai:

\[
x\succ\_{cc}y \iff
\big(r(x)<r(y)\big)\lor
\big(r(x)=r(y)\land CD(x)>CD(y)\big),
\]

dengan \(r\) rank nondominated dan \(CD\) crowding distance. Constraint repair harus reproducible.

### NSGA-II dan archive

NSGA-II melakukan nondominated sorting, crowding distance, parent selection berbasis binary tournament, dan elitist survival dari gabungan parent+offspring. Preset pilot memakai populasi 30, 30 offspring/generasi, 50 generasi, tiga seed awal, dan budget maksimum 1.530 evaluasi/run. Pareto archive maksimum 100 kandidat feasible nondominated dan menjadi sumber path deposit ACO. Nilai ini provisional; protokol lengkap ada di `experiments.md`.

### Inisialisasi dan siklus iteratif

Satu individu adalah pasangan lintasan dan komposisi musuh, `X_i=(P_i,CW_i)`. Untuk pilot v0.1, populasi awal berukuran 30: ACO membangun 30 path dari pheromone awal `τ0=1`, 30 komposisi feasible dibuat acak dengan seed, lalu kedua set dipasangkan satu-ke-satu setelah seeded shuffle. Komposisi tower yang dikonfirmasi ialah Basic ×3, Sniper ×3, dan Splash ×3.

Setiap generasi menjalankan tahapan berikut secara berulang.

1. NSGA-II menggunakan populasi yang sudah dievaluasi untuk binary tournament berdasarkan rank dan crowding distance. GA menerapkan crossover blok batch dan mutasi tipe/jumlah pada komposisi musuh untuk menghasilkan offspring composition.
2. ACO membangun 30 path baru dari koneksi kandidat yang feasible dengan pheromone saat ini. Path dipasangkan satu-ke-satu dengan 30 komposisi offspring setelah seeded shuffle. Crossover/mutasi path tidak diasumsikan; variasi path berasal dari konstruksi ACO yang dipandu pheromone dan seleksi survivor berbasis objective.
3. Constraint diperiksa sebelum simulasi. Kandidat yang melanggar batas tetapi dapat diperbaiki boleh melalui repair deterministik yang hanya memulihkan feasibility; jika repair gagal, kandidat ditolak dan dibuat ulang. Path yang dibangun ACO tetap harus divalidasi terhadap endpoint, waypoint, ortogonalitas, dan sel tower.
4. Setiap kandidat final yang valid disimulasikan satu kali. Kedua objective dihitung dari versi kandidat yang sama: `f1=|H_f-20|` menggunakan hasil simulasi dan `f2=-E(P)` menggunakan path final. Jika ada perubahan kandidat setelah tahap ini, kandidat wajib disimulasikan dan dievaluasi ulang.
5. NSGA-II melakukan environmental selection dari gabungan parent dan offspring untuk membentuk populasi generasi berikutnya. Archive nondominated diperbarui, lalu pheromone menguap dan menerima deposit dari path dalam Pareto archive.
6. Siklus kembali ke konstruksi offspring sampai budget evaluasi atau kriteria berhenti yang telah ditetapkan tercapai.

Dengan demikian, iterasi GA/NSGA-II berada pada pembentukan offspring dan pemilihan survivor antargenerasi, sementara ACO berulang kali mengonstruksi path dengan panduan pheromone yang diperbarui. Objective tidak dihitung sebelum dan sesudah simulasi sebagai dua pemeriksaan terpisah: simulasi menghasilkan `H_f`, kemudian objective dinilai pada kandidat final. Karena `f1` meminimalkan deviasi dari HP target 20, formulasi ini mencari hasil mendekati target tersebut; ia tidak menyatakan bahwa setiap path hasil repair pasti lebih sulit. Kesulitan atau trade-off tampak dari nilai objective dan seleksi populasi.

## 3.7 Rancangan Eksperimen

Penelitian terdiri atas empat eksperimen untuk mengevaluasi komponen secara individual dan dalam hybrid, membandingkan metode, mengukur pengaruh parameter, serta menganalisis trade-off solusi. Kontribusi komponen diperiksa melalui perbandingan hybrid penuh dengan varian ablation.

**Tabel 3.5. Rancangan eksperimen**

| Kode | Fokus                        | Metode atau varian                                                                          | Evaluasi utama                                                     |
| ---- | ---------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| A    | Perbandingan algoritma utama | Random Search + Pareto filtering; NSGA-II; SPEA2; hybrid ACO–GA–NSGA-II                     | HV, IGD, GD, spread/spacing, feasibility, jumlah evaluasi, runtime |
| B    | Ablation study               | Hybrid penuh; tanpa ACO; tanpa GA; tanpa NSGA-II                                            | Perubahan kualitas, keragaman, dan feasibility terhadap hybrid     |
| C    | Sensitivitas parameter       | Ukuran populasi/generasi, operator GA, parameter ACO, dan batas representasi yang disetujui | Respons metrik terhadap perubahan parameter                        |
| D    | Karakteristik Pareto         | Himpunan solusi nondominated                                                                | Trade-off objective dan karakteristik lintasan serta wave          |

Untuk Eksperimen A, seluruh metode menggunakan environment, constraint, seed set, dan budget evaluasi simulator yang sebanding. Metode feasible untuk pembanding perlu ditetapkan sebelum run.

**Tabel 3.6. Varian ablation**

| Varian        | Komponen aktif   | Pengganti komponen yang dihilangkan                                       |
| ------------- | ---------------- | ------------------------------------------------------------------------- |
| Hybrid penuh  | ACO, GA, NSGA-II | —                                                                         |
| Tanpa ACO     | GA, NSGA-II      | Waypoint GA atau random feasible; pilih dan bekukan satu                  |
| Tanpa GA      | ACO, NSGA-II     | Operator mutasi/pencarian batch alternatif; tetapkan sebelum run          |
| Tanpa NSGA-II | ACO, GA          | Weighted-sum/scalarized selection dengan bobot yang ditetapkan sebelumnya |

Pengganti pada tabel mengikuti preset ablation pilot di `experiments.md`. Budget dan seed disamakan dengan hybrid sejauh memungkinkan.

**Tabel 3.7. Kandidat rentang sensitivitas parameter**

| Parameter                    | Nilai pilot yang pernah diusulkan                  | Status                                                    |
| ---------------------------- | -------------------------------------------------- | --------------------------------------------------------- |
| Ukuran populasi              | 20, 30, 50 dengan budget tetap 1.530 evaluasi      | Rekomendasi pilot; jumlah generasi efektif menyesuaikan N |
| Probabilitas crossover batch | 0,6; 0,8; 0,9                                      | Rekomendasi pilot                                         |
| Probabilitas mutasi tipe     | 0,05; 0,1; 0,2                                     | Rekomendasi pilot                                         |
| Probabilitas mutasi jumlah   | 0,05; 0,1; 0,2                                     | Rekomendasi pilot                                         |
| ACO α                        | 0,5; 1,0; 2,0                                      | Rekomendasi pilot                                         |
| ACO β                        | 1,0; 2,0; 3,0                                      | Rekomendasi pilot                                         |
| Laju evaporasi ACO ρ         | 0,1; 0,2; 0,4                                      | Rekomendasi pilot                                         |
| Batas waypoint/count         | Waypoint 1–12; batch 0–10, wave 1–20, total 25–100 | Rekomendasi pilot v0.1                                    |

Grid sensitivitas awal menggunakan one-factor-at-a-time pada budget tetap 1.530 evaluasi/run. Nilai ini provisional dan dapat disesuaikan setelah pilot; interval spawn 1 detik merupakan aturan simulasi yang dikonfirmasi, bukan variabel sensitivitas.

Eksperimen D melaporkan HV, IGD, GD, spread/spacing, runtime, jumlah evaluasi, dan feasibility, disertai visualisasi solusi ekstrem serta kompromi. Preset pilot menggunakan reference point HV `(81,1)`, IGD/GD pooled nondominated set, 3 seed pilot dan uji Wilcoxon berpasangan/Cliff’s delta/Holm pada α=0,05 sebagai rekomendasi awal. Protokol konfirmatori tetap ditinjau sebelum studi utama.

## 3.8 Pengumpulan dan analisis data

Setiap run menyimpan konfigurasi/version, metode/varian, seed, budget evaluasi, log kandidat/objective, constraint/repair, status feasibility, runtime, diagnostic simulator, dan archive akhir. Ringkasan hasil menyertakan variasi antar-seed dan prosedur statistik yang dipilih sebelumnya. Plot Pareto menggunakan arah objective minimisasi yang konsisten. Hasil numerik hanya dilaporkan setelah run selesai dan data sumber tersedia.

## 3.9 Perangkat dan Reproduksibilitas

| Aspek | Nilai yang dipakai (pilot) |
| --- | --- |
| Sistem operasi | Windows 11 (10.0.26300, `Windows-11-10.0.26300-SP0`) |
| Runtime | Python 3.14.6 (engine/eksperimen), Node 24.17.0 (paritas/prototype smoke/E2E) |
| Dependensi eksternal engine | Tidak ada (stdlib Python); matplotlib opsional untuk plot |
| Preset | `pilot-v0.1`, `prototype_version` 0.2.0, config fingerprint `25f48c19c11a236c` |
| Seed | `[42]` (default 42) |
| Budget evaluasi | 1530 per run (30 populasi awal + 50 generasi × 30 offspring) |
| Parameter kunci | populasi 30, arsip 100, ACO α=1.0 β=2.0 ρ=0.2 Q=1 τ0=1, GA pc=0.8 pt=0.1 pn=0.1, referensi HV/IGD/GD `(81.0, 1.0)` |
| Lokasi kode/data | kode `engine/`, `prototype/`; hasil `artifacts/experiments/` (A–D + `analysis.md`); figure `artifacts/figures/`; verifikasi `artifacts/verification/` |

Seluruh parameter dan seed dibaca dari `engine/configs/frozen_config.json` (`exp_common.py`); `analysis.md` dihasilkan dari CSV/JSON hasil run.

---

# BAB 4 HASIL DAN PEMBAHASAN

> **Catatan:** seluruh angka di bab ini berasal dari **satu run per konfigurasi** (seed 42, budget 1530 evaluasi/run, preset `pilot-v0.1`, config fingerprint `25f48c19c11a236c`, 2026-12-14). Dengan satu run, variabilitas antar-run tidak dapat diestimasi; nilai yang dilaporkan adalah hasil run tersebut, bukan rata-rata populasi dengan simpangan baku. Tidak ada klaim signifikansi statistik karena protokol inferensial (jumlah seed konfirmatori, uji, effect size, koreksi multiple comparison) masih TBD.

## 4.1 Hasil Verifikasi Simulator

Acceptance gate implementasi dijalankan ulang setelah perubahan preset (range Basic 2 / Sniper 5 / Splash 1, Tank HP 200) dan regenerasi config/parity. Semua gate lulus.

**Tabel 4.1. Hasil acceptance gate implementasi**

| Gate | Cek | Hasil |
| --- | --- | --- |
| 1 | Path tersambung S→G, ortogonal, feasible, dalam batas waypoint | PASS |
| 2 | Batch kosong dilewati; batch aktif interval 1 detik antar-musuh | PASS |
| 3 | Batch berikutnya mulai setelah batch sebelumnya selesai di-spawn (meski musuh masih hidup) | PASS |
| 4 | Targeting, damage, splash, leak, HP Base konsisten | PASS |
| 5 | Dua objective dihitung dengan arah minimisasi benar | PASS |
| 6 | Dominance/crowding/archive NSGA-II nondominated; pheromone dari archive | PASS |
| 7 | Seed+konfigurasi sama deterministik (mode penelitian) | PASS |
| 8 | Kasus acuan HTML dan Python selaras | PASS (9/9, atol 1e-6) |

**Tabel 4.2. Bukti verifikasi otomatis**

| Perintah | Hasil | Bukti |
| --- | --- | --- |
| `python -m unittest discover -s engine/tests` | return code 0 (77 test, OK) | `artifacts/verification/unittest.log` |
| `node engine/scripts/parity_check.mjs` | 9/9 PASS (atol 0.000001) | `artifacts/verification/parity.log` |
| `node engine/scripts/prototype_smoke.mjs` | PASS | `artifacts/verification/prototype-smoke.log` |
| `node engine/scripts/evolution_smoke.mjs` | PASS | `artifacts/verification/evolution-smoke.log` |
| `node engine/scripts/browser_e2e.mjs` | PASS (headless Chromium) | `artifacts/verification/browser-e2e.log` |
| `python engine/scripts/run_acceptance.py` | Overall PASS (8/8 gate) | `artifacts/verification/acceptance-report.md` |

Tidak ada kegagalan yang tersisa pada gate pilot ini. Catatan: penurunan range Splash ke 1 sempat membuat layout heatmap lama infeasible (kuota 2 sel per tower tidak terpenuhi); builder diperbaiki menjadi penempatan path-aware (tower ditempatkan di sel non-path yang melihat ≥2 sel path unik, Splash pada sudut path). Layout/path baru lolos verifikasi.

## 4.2 Hasil Eksperimen A — Perbandingan algoritma

**Protokol.** 4 metode (Random Search + Pareto filtering, NSGA-II, SPEA2, hybrid ACO–GA–NSGA-II) × 1 run (seed 42) × 1530 evaluasi/run. Referensi front dipool dari seluruh arsip A (proxy pilot; front 2 titik). Metrik: HV/IGD/GD/spacing (reference point `(81, 1)`), feasibility, runtime. Semua run feasibility 1.000.

**Tabel 4.3. Hasil Eksperimen A (satu run, seed=42, budget 1530)**

| Metode | HV ↑ | IGD ↓ | GD ↓ | Spacing ↓ | Feasibility | Runtime (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Random Search + Pareto | 3112.60 | 4.327 | 20.241 | 19.676 | 1.000 | 63.80 |
| NSGA-II | 3141.30 | 4.159 | 5.117 | 4.614 | 1.000 | 110.06 |
| SPEA2 | 3173.78 | 4.257 | 9.107 | 4.381 | 1.000 | 104.73 |
| Hybrid ACO–GA–NSGA-II | 3365.06 | 0.000 | 0.000 | 0.000 | 1.000 | 173.82 |

*Catatan: satu run per metode; simpangan baku antar-run tidak dapat diestimasi dari data ini. Nilai 0.000 pada hybrid adalah IGD/GD/spacing terhadap front referensi yang dibentuk dari arsipnya sendiri, bukan bukti variasi nol.*

**Tabel 4.4. Perbandingan HV vs hybrid (deskriptif, seed=42)**

| Baseline | Hybrid menang | Baseline menang | Seri | ΔHV (hybrid−baseline) |
| --- | ---: | ---: | ---: | ---: |
| Random Search + Pareto | 1 | 0 | 0 | +252.47 |
| NSGA-II | 1 | 0 | 0 | +223.77 |
| SPEA2 | 1 | 0 | 0 | +191.28 |

*Catatan: kolom menang/seri hanya merangkum satu pasangan run pada seed 42, bukan hitungan uji berpasangan.*

![Gambar 4.1. Front Pareto per metode (arsip dipool) — Eksperimen A](../artifacts/figures/A_fronts.png)

![Gambar 4.2. Mean hypervolume per metode — Eksperimen A](../artifacts/figures/A_hypervolume.png)

![Gambar 4.3. Mean IGD per metode — Eksperimen A](../artifacts/figures/A_igd.png)

![Gambar 4.4. Mean runtime per metode (budget sama) — Eksperimen A](../artifacts/figures/A_runtime.png)

**Pembahasan.** Pada run seed 42, hybrid memiliki HV tertinggi (3365.06); IGD/GD/spacing 0 karena front referensi A dibentuk dari arsip hybrid itu sendiri, sehingga angka 0 pada kolom tersebut tidak dapat dibaca sebagai kualitas absolut. SPEA2 dan NSGA-II berada di atas Random Search pada HV, tetapi jaraknya ke front hybrid masih besar (ΔHV +191 sampai +252). Random Search tercepat (63.8 s) dan hybrid terlama (173.8 s) pada budget sama; selisih ini mencerminkan biaya konstruksi ACO + evaluasi path/wave, bukan perbedaan jumlah evaluasi. Karena hanya satu run, perbedaan ini adalah observasi pilot; estimasi variabilitas dan uji berpasangan (Cliff's delta/Holm) sesuai protokol masih TBD.

## 4.3 Hasil Eksperimen B — Ablation study

**Protokol.** 4 varian × 1 run (seed 42) × 1530 evaluasi. Pengganti: tanpa ACO = path feasible acak; tanpa GA = batch acak; tanpa NSGA-II = weighted sum (`0.5/0.5`, skala `f1/80`, `1+f2/94.2`). Referensi front dipool dari arsip B, sehingga nilai IGD hybrid berbeda dari Eksperimen A.

**Tabel 4.5. Hasil ablation (satu run, seed=42, budget 1530)**

| Varian | HV ↑ | IGD ↓ | GD ↓ | Spacing ↓ | Feasibility | Runtime (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Hybrid (full) | 3365.06 | 0.563 | 1.521 | 0.000 | 1.000 | 162.29 |
| No ACO (random path) | 3141.30 | 4.432 | 5.868 | 4.614 | 1.000 | 83.38 |
| No GA (random batches) | 3297.16 | 4.318 | 17.008 | 6.192 | 1.000 | 93.14 |
| No NSGA-II (weighted sum) | 3366.19 | 0.000 | 0.000 | 0.000 | 1.000 | 159.07 |

*Catatan: satu run per varian; tidak ada estimasi simpangan baku antar-run.*

**Tabel 4.6. Delta terhadap hybrid penuh (positif = ablation lebih baik)**

| Varian | Pengganti | ΔHV | ΔIGD | Δruntime (s) |
| --- | --- | ---: | ---: | ---: |
| No ACO (random path) | random feasible path + GA + NSGA-II | −223.77 | +3.869 | −78.91 |
| No GA (random batches) | ACO + random batches + NSGA-II | −67.91 | +3.755 | −69.15 |
| No NSGA-II (weighted sum) | ACO + GA + weighted-sum selection | +1.13 | −0.563 | −3.22 |

![Gambar 4.5. Hypervolume ablation — Eksperimen B](../artifacts/figures/B_hypervolume.png)

![Gambar 4.6. IGD ablation — Eksperimen B](../artifacts/figures/B_igd.png)

**Pembahasan.** Penghilangan ACO memberi penurunan HV terbesar (−223.77) dan kenaikan IGD (+3.869), mengindikasikan konstruksi path berbasis pheromone/heuristik berperan pada front pilot ini. Penghilangan GA juga menurunkan HV (−67.91) dan menaikkan IGD/GD, tetapi dampaknya lebih kecil daripada ACO. Varian tanpa NSGA-II (weighted sum) sedikit di atas hybrid penuh pada HV (+1.13) dengan IGD 0 pada reference B; ini menunjukkan skalarisasi berbobot dapat kompetitif pada run ini, tetapi tidak membuktikan dominasi umum karena weighted sum hanya mengoptimalkan satu preferensi skalar dan cakupan front-nya sensitif pada bobot/skala. Perlu replikasi multi-seed sebelum klaim kontribusi komponen.

## 4.4 Hasil Eksperimen C — Sensitivitas parameter

**Protokol.** One-factor-at-a-time pada grid pilot, budget evaluasi dibatasi 1530 per run, seed 42. Faktor: population {20, 30, 50}, crossover {0.6, 0.8, 0.9}, mut_type {0.05, 0.1, 0.2}, mut_count {0.05, 0.1, 0.2}, α {0.5, 1.0, 2.0}, β {1.0, 2.0, 3.0}, ρ {0.1, 0.2, 0.4}. Spawn interval 1 detik tidak divariasikan (aturan dikonfirmasi).

**Tabel 4.7. Hasil sensitivitas (satu run per konfigurasi, seed=42)**

| Faktor | Nilai | HV ↑ | IGD ↓ | Evaluasi terpakai | Generasi | Feasibility |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| population† | 20 | 3366.19 | 0.000 | 1020 | 50 | 1.000 |
| population† | 30 | 3365.06 | 0.563 | 1530 | 50 | 1.000 |
| population† | 50 | 3365.29 | 0.903 | 1530 | 30 | 1.000 |
| crossover | 0.6 | 3365.63 | 0.563 | 1530 | 50 | 1.000 |
| crossover | 0.8 | 3365.06 | 0.563 | 1530 | 50 | 1.000 |
| crossover | 0.9 | 3364.16 | 1.000 | 1530 | 50 | 1.000 |
| mut_type | 0.05 | 3365.66 | 0.526 | 1530 | 50 | 1.000 |
| mut_type | 0.1 | 3365.06 | 0.563 | 1530 | 50 | 1.000 |
| mut_type | 0.2 | 3361.73 | 1.000 | 1530 | 50 | 1.000 |
| mut_count | 0.05 | 3333.43 | 0.789 | 1530 | 50 | 1.000 |
| mut_count | 0.1 | 3365.06 | 0.563 | 1530 | 50 | 1.000 |
| mut_count | 0.2 | 3366.19 | 0.000 | 1530 | 50 | 1.000 |
| aco_alpha | 0.5 | 3364.78 | 1.000 | 1530 | 50 | 1.000 |
| aco_alpha | 1.0 | 3365.06 | 0.563 | 1530 | 50 | 1.000 |
| aco_alpha | 2.0 | 3295.05 | 2.150 | 1530 | 50 | 1.000 |
| aco_beta | 1.0 | 3362.13 | 2.000 | 1530 | 50 | 1.000 |
| aco_beta | 2.0 | 3365.06 | 0.563 | 1530 | 50 | 1.000 |
| aco_beta | 3.0 | 3330.71 | 1.075 | 1530 | 50 | 1.000 |
| aco_rho | 0.1 | 3366.19 | 0.000 | 1530 | 50 | 1.000 |
| aco_rho | 0.2 | 3365.06 | 0.563 | 1530 | 50 | 1.000 |
| aco_rho | 0.4 | 3328.09 | 1.274 | 1530 | 50 | 1.000 |

*Catatan: satu run per konfigurasi; tidak ada estimasi simpangan baku antar-run.*

† **Faktor population bukan efek populasi terisolasi.** Budget hanya menjadi batas atas, sedangkan jumlah offspring per generasi sama dengan ukuran populasi (`n = min(mu, sisa budget)`). Akibatnya ketiga baris mencampur ukuran populasi, jumlah generasi efektif, dan utilisasi budget:

| Population | Evaluasi awal | Generasi | Evaluasi terpakai | Sisa budget |
| ---: | ---: | ---: | ---: | ---: |
| 20 | 20 | 50 (batas generasi) | 1020 | 510 tidak terpakai |
| 30 | 30 | 50 | 1530 | 0 |
| 50 | 50 | 30 (budget habis) | 1530 | 0 |

Baris population 20 mencapai HV 3366.19 dengan hanya 1020 evaluasi, sedangkan population 50 memakai 1530 evaluasi dalam 30 generasi; keduanya tidak sebanding secara budget. Karena itu baris population harus dibaca sebagai trade-off populasi–generasi–utilisasi budget, bukan sebagai bukti bahwa ukuran populasi tertentu lebih baik.

![Gambar 4.7. Respons hypervolume terhadap nilai faktor — Eksperimen C](../artifacts/figures/C_hypervolume.png)

![Gambar 4.8. Respons IGD terhadap nilai faktor — Eksperimen C](../artifacts/figures/C_igd.png)

**Pembahasan.** Semua konfigurasi feasible (1.000). Respons paling terlihat ada pada parameter ACO: α=2.0 menurunkan HV paling jauh (3295.05; IGD 2.150), dan ρ=0.4 juga menurunkan HV (3328.09). Nilai default pilot (α=1, β=2, ρ=0.2) berada di dekat puncak tetapi bukan titik terbaik tunggal pada semua faktor (mis. ρ=0.1 dan mut_count=0.2 sedikit lebih tinggi HV-nya pada run ini). Mutasi tipe tinggi (0.2) menurunkan HV. Baris population tidak dapat ditafsirkan sebagai efek ukuran populasi: pada budget tetap, populasi 20 hanya memakai 1020 evaluasi (50 generasi), populasi 30 memakai 1530 evaluasi (50 generasi), dan populasi 50 memakai 1530 evaluasi (30 generasi). Karena OFAT dan satu run, efek interaksi dan variabilitas antar-run belum terukur; grid ini hanya panduan penalaan pilot.

## 4.5 Hasil Eksperimen D — Karakteristik Pareto

**Protokol.** Arsip hybrid Eksperimen A dipool (1 run, 3 solusi objektif berbeda, 2 titik nondominated). Tidak ada run simulator baru.

**Tabel 4.8. Ringkasan front Pareto hybrid**

| Metrik | Nilai |
| --- | ---: |
| Run hybrid dipool | 1 |
| Titik objektif berbeda (pool) | 3 |
| Ukuran front nondominated | 2 |
| Hypervolume (ref 81.0, 1.0) | 3365.06 |
| Spacing | 0.000 |

**Tabel 4.9. Solusi representatif (ekstrem/kompromi)**

| Solusi | f1 = abs(HP−20) ↓ | E(P) ↑ | f2 = −E(P) ↓ | HP akhir | Panjang path | Waypoint internal | B/F/T | Spawned | Killed | Leaked | Durasi (s) | End |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | --- |
| min_f1 (HP terdekat target) | 0.00 | 39.995 | −39.995 | 20.0 | 38 | 9 | 24/12/54 | 90 | 60 | 30 | 158.4 | completed |
| min_f2 / knee (exposure tertinggi) | 2.00 | 40.558 | −40.558 | 18.0 | 38 | 11 | 23/9/56 | 88 | 56 | 32 | 162.4 | completed |

*Catatan: objective yang dioptimasi adalah minimisasi `f1` dan `f2 = −E(P)`; keduanya lebih kecil lebih baik. Exposure `E(P)` dilaporkan positif untuk pembacaan intuitif dan nilainya sama dengan `−f2`.*

Path (min_f1): `(0,7)-(12,7)-(12,4)-(11,4)-(11,5)-(7,5)-(7,6)-(6,6)-(6,3)-(14,3)-(14,7)`.
Path (min_f2/knee): `(0,7)-(12,7)-(12,4)-(11,4)-(11,5)-(7,5)-(7,6)-(6,6)-(6,3)-(13,3)-(13,5)-(14,5)-(14,7)`.

![Gambar 4.9. Front Pareto hybrid terpool — Eksperimen D](../artifacts/figures/D_pareto_front.png)

**Individu representatif (screenshot prototype, direkonstruksi dari arsip seed 42).**

![Gambar 4.10. Individu min_f1 (HP tepat target; f1=0.00, E(P)=39.995, f2=−39.995)](../artifacts/figures/D_min_f1.png)

![Gambar 4.11. Individu min_f2/knee (exposure tertinggi; f1=2.00, E(P)=40.558, f2=−40.558)](../artifacts/figures/D_min_f2.png)

**Pembahasan.** Front pilot berisi 2 titik dengan trade-off kecil: solusi min_f1 tepat mencapai target HP (20) dengan E(P)=39.995 (f2=−39.995), sedangkan solusi min_f2/knee menaikkan E(P) sebesar 0.563 (f2 menjadi −40.558) tetapi HP turun 2 poin (18) dan leak naik (32). Keduanya memakai path panjang 38 sel dan komposisi berat Tank (54–56 Tank dari 88–90 musuh), konsisten dengan tekanan damage-leak tinggi. Exposure adalah proksi geometris (DPS nominal × cakupan sel path unik, dinormalisasi panjang path), bukan damage aktual; karena itu interpretasi gameplay tetap memakai diagnostik simulator (spawned/killed/leaked/HP/durasi). Front kecil (2 titik, satu run) menunjukkan perlunya perluasan seed/budget sebelum klaim bentuk front.

## 4.6 Keterbatasan dan validitas

- **Seed/budget pilot.** Semua angka berasal dari satu run (seed 42) dengan budget hingga 1530 evaluasi; tidak ada replikasi antar-seed sehingga variabilitas dan simpangan baku tidak dapat diestimasi. Tidak ada inferensi statistik.
- **Utilisasi budget pada faktor population.** Budget adalah batas atas, bukan jaminan jumlah evaluasi terpakai; population 20 hanya memakai 1020 evaluasi. Perbandingan antarnilai population karena itu bukan perbandingan budget setara.
- **Parameter provisional.** Statistik tower/musuh, batas K/count, wave gap, dt, formula exposure, bobot/skala weighted sum, dan reference point adalah nilai pilot v0.1, bukan nilai tervalidasi.
- **Representativitas objective.** `f1` hanya deviasi HP akhir; `f2 = −E(P)` adalah exposure geometris. `E(P)` menjumlahkan DPS nominal tower (`damage × fire_rate`) per sel path unik dalam range dan menormalisasinya dengan panjang path. Formula ini **tidak memodelkan efek area Splash secara penuh**: DPS dihitung nominal per tower, tanpa hit multi-target, tanpa tumpang-tindih radius splash pada cluster musuh, dan tanpa dinamika damage nyata (targeting, overkill, timing). Objective juga tidak mencakup fairness, durasi, atau pengalaman pemain.
- **Metode pembanding.** NSGA-II/SPEA2 baseline memakai representasi/operator feasible yang sama dengan domain; perbandingan bukan terhadap implementasi eksternal yang sudah mapan.
- **Sensitivitas OFAT.** Tidak menangkap interaksi parameter; hasil sensitif pada run tunggal. Faktor population tercampur dengan jumlah generasi efektif dan utilisasi budget (lihat 4.4).
- **Validitas eksternal.** Satu peta 15×15, satu layout tower beku, satu preset stat; belum ada uji pada konfigurasi lain atau validasi pemain/desainer.
- **Lingkungan.** Simulator diskret deterministik (Python stdlib), bukan engine game nyata; hasil gameplay perlu dikonfirmasi di lingkungan target.

---

# BAB 5 KESIMPULAN DAN SARAN

> **Catatan:** kesimpulan berikut menjawab rumusan masalah berdasarkan hasil pilot Bab 4 (satu run per konfigurasi, seed 42, budget hingga 1530 evaluasi, preset `pilot-v0.1`). Klaim bersifat deskriptif dan terbatas pada konfigurasi pilot; konfirmasi memerlukan replikasi multi-seed dan protokol statistik yang masih TBD.

## 5.1 Kesimpulan

1. **Representasi dan implementasi.** Representasi gabungan path (waypoint ortogonal, batas K=1..12, kuota ≥2 sel unik dalam range per tower) dan komposisi wave (5 wave × 3 slot, batas count/wave/total) dapat diimplementasikan dan dievaluasi secara deterministik. Simulator lolos acceptance gate (8/8) dan paritas HTML–Python (9/9, atol 1e-6); constraint feasibility terjaga (feasibility 1.000 pada seluruh run A–C).

2. **Perbandingan metode utama (A).** Pada satu run seed 42, hybrid ACO–GA–NSGA-II mencapai HV tertinggi (3365.06) di atas SPEA2 (3173.78; ΔHV +191.28), NSGA-II (3141.30; +223.77), dan Random Search (3112.60; +252.47), dengan runtime terbesar (173.82 s) pada budget sama. IGD/GD/spacing hybrid bernilai 0 karena front referensi dibentuk dari arsipnya sendiri, sehingga bukan ukuran kualitas absolut. Hasil ini mendukung kelayakan hybrid pada pilot, tetapi belum merupakan bukti keunggulan signifikan.

3. **Kontribusi komponen (B).** Penghilangan ACO menurunkan HV paling besar (−223.77; IGD +3.869), diikuti penghilangan GA (−67.91; IGD +3.755). Varian tanpa NSGA-II (weighted sum) sedikit lebih tinggi HV-nya (+1.13) pada run ini, sehingga kontribusi seleksi NSGA-II terhadap cakupan front belum dapat disimpulkan positif; perlu multi-seed dan analisis distribusi front.

4. **Sensitivitas parameter (C).** Semua konfigurasi OFAT feasible. Parameter ACO paling sensitif: α=2.0 (HV 3295.05) dan ρ=0.4 (HV 3328.09) menurunkan HV terbesar relatif ke default (α=1, β=2, ρ=0.2, HV 3365.06). Faktor population tidak dapat ditafsirkan sebagai efek populasi terisolasi: pada budget tetap, population 20 memakai 1020 evaluasi (50 generasi), population 30 memakai 1530 evaluasi (50 generasi), dan population 50 memakai 1530 evaluasi (30 generasi). Baris population karena itu merupakan trade-off populasi–generasi–utilisasi budget.

5. **Karakteristik Pareto (D).** Front hybrid pilot berisi 2 titik nondominated (HV 3365.06): solusi min_f1 mencapai HP tepat target 20 dengan E(P)=39.995 (f2=−39.995) dan leak 30, sedangkan solusi min_f2/knee memberi E(P) lebih tinggi 40.558 (f2=−40.558) dengan HP 18 dan leak 32. Trade-off f1–f2 kecil tetapi eksplisit; exposure adalah proksi geometris sehingga interpretasi harus dibaca bersama diagnostik combat.

## 5.2 Saran

1. Jalankan replikasi multi-seed (≥10 seed berpasangan) dengan protokol statistik yang telah dikunci (uji, effect size, α, koreksi) sebelum klaim perbandingan.
2. Bekukan parameter final (stat tower/musuh, batas K/count, reference point/front, bobot/skala) lewat pilot terpisah; laporkan versi config per campaign.
3. Samakan utilisasi budget saat menguji ukuran populasi (mis. sesuaikan jumlah generasi atau laporkan evaluasi terpakai), agar efek populasi tidak tercampur dengan jumlah generasi.
4. Perluas analisis front: sebaran solusi, indikator spread/spacing pada front non-degenerate, dan visualisasi path/wave per titik representatif.
5. Evaluasi pada beberapa layout tower/peta dan variasi budget untuk menguji validitas eksternal.
6. Tambah objective/diagnostik gameplay (durasi, fairness, variansi damage, efek area Splash) dan validasi dengan playtest/desainer bila domain diperluas ke engine game nyata.

---

# DAFTAR PUSTAKA

Deb, K., Pratap, A., Agarwal, S., & Meyarivan, T. (2002). A fast and elitist multiobjective genetic algorithm: NSGA-II. _IEEE Transactions on Evolutionary Computation, 6_(2), 182–197. https://doi.org/10.1109/4235.996017

Dorigo, M., Maniezzo, V., & Colorni, A. (1996). Ant system: Optimization by a colony of cooperating agents. _IEEE Transactions on Systems, Man, and Cybernetics, Part B (Cybernetics), 26_(1), 29–41. https://doi.org/10.1109/3477.484436

Du, Y., Li, J., Hou, X., Lu, H., Liu, S. C., Guo, X., Yang, K., & Tang, Q. (2019). Automatic level generation for tower defense games. In _Proceedings of the 2019 IEEE 3rd Information Technology, Networking, Electronic and Automation Control Conference (ITNEC)_ (pp. 670–676). IEEE. https://doi.org/10.1109/ITNEC.2019.8728989

Hendrikx, M., Meijer, S., van der Velden, J., & Iosup, A. (2013). Procedural content generation for games: A survey. _ACM Transactions on Multimedia Computing, Communications, and Applications, 9_(1), Article 1. https://doi.org/10.1145/2422956.2422957

Holland, J. H. (1992). _Adaptation in natural and artificial systems: An introductory analysis with applications to biology, control, and artificial intelligence_ (2nd ed.). MIT Press. https://doi.org/10.7551/mitpress/1090.001.0001

Srinivas, N., & Deb, K. (1994). Multiobjective optimization using nondominated sorting in genetic algorithms. _Evolutionary Computation, 2_(3), 221–248. https://doi.org/10.1162/evco.1994.2.3.221

Togelius, J., Yannakakis, G. N., Stanley, K. O., & Browne, C. (2011). Search-based procedural content generation: A taxonomy and survey. _IEEE Transactions on Computational Intelligence and AI in Games, 3_(3), 172–186. https://doi.org/10.1109/TCIAIG.2011.2148116

Wattanapornprom, W., Satsuk, C., Sirisakornsakul, T., & Susutti, W. (2024). Automating tower defense game level design with evolutionary algorithms. In _Proceedings of the 2024 28th International Computer Science and Engineering Conference (ICSEC)_ (pp. 283–288). IEEE. https://doi.org/10.1109/ICSEC62781.2024.10770629

Withington, O., Cook, M., & Tokarchuk, L. (2024). On the evaluation of procedural level generation systems. In _Proceedings of the 19th International Conference on the Foundations of Digital Games_. https://doi.org/10.1145/3649921.3650016

Zitzler, E., Thiele, L., Laumanns, M., Fonseca, C. M., & Grunert da Fonseca, V. (2003). Performance assessment of multiobjective optimizers: An analysis and review. _IEEE Transactions on Evolutionary Computation, 7_(2), 117–132. https://doi.org/10.1109/TEVC.2003.810758

---

## Daftar pemeriksaan sebelum naskah final

1. Verifikasi metadata referensi konferensi terhadap paper penuh sebelum naskah final.
2. Perluas perbandingan representasi, metode, objective, dan evaluasi pada penelitian Tower Defense terdahulu.
3. Kunci seluruh parameter pilot (stat, reference point, bobot/skala, protokol statistik) dan selaraskan Bab 3 dengan dokumen rancangan serta spesifikasi sistem.
4. Jalankan replikasi multi-seed konfirmatori dan isi analisis statistik (uji, effect size, koreksi).
5. Sesuaikan format akhir dengan panduan institusi atau program studi.
