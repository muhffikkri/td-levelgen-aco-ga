# Optimasi Multiobjektif Lintasan dan Komposisi Wave pada Tower Defense dengan Hybrid ACO–GA–NSGA-II

> **Status dokumen:** draf kerangka laporan. Bab 1–3 berisi rancangan penelitian berdasarkan keputusan yang tersedia. Bab 4–5 belum diisi dengan hasil atau kesimpulan karena eksperimen belum selesai. Lengkapi bagian bertanda **[TBD]** setelah parameter dan protokol dikunci.

## Catatan status informasi

1. **Dikonfirmasi**: disetujui dalam perancangan, termasuk grid/endpoints, spawn interval, batch kosong, pemilihan kandidat waypoint ACO, dan deposit pheromone dari lintasan nondominated.
2. **Baseline rancangan**: tercatat dalam percakapan, tetapi perlu dikunci untuk studi utama.
3. **Rekomendasi pilot**: calon nilai untuk diuji, bukan keputusan optimal.
4. **TBD**: belum diputuskan dan tidak boleh ditulis sebagai fakta final.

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

Sistem operasi, perangkat keras, runtime, dependensi, konfigurasi final, seed, serta lokasi kode dan data dicatat setelah implementasi. Informasi tersebut saat ini TBD.

---

# BAB 4 HASIL DAN PEMBAHASAN

> **Menunggu hasil eksperimen.** Jangan mengisi angka, grafik, peringkat algoritma, signifikansi statistik, atau klaim peningkatan sebelum data tervalidasi tersedia.

## 4.1 Hasil Verifikasi Simulator

Status acceptance gate, kasus acuan, kegagalan yang ditemukan, dan perbaikannya: **[TBD]**.

## 4.2 Hasil Eksperimen A — Perbandingan algoritma

Tabel hasil HV, IGD, GD, spread/spacing, feasibility, evaluasi, dan runtime per metode: **[TBD]**.

Pembahasan hasil dan analisis statistik: **[TBD]**.

## 4.3 Hasil Eksperimen B — Ablation study

Tabel varian, komponen yang dihilangkan, metrik, dan perubahan terhadap hybrid: **[TBD]**.

Pembahasan kontribusi komponen: **[TBD]**.

## 4.4 Hasil Eksperimen C — Sensitivitas parameter

Konfigurasi yang diuji, respons metrik, dan interaksi yang diamati: **[TBD]**.

Pembahasan: **[TBD]**.

## 4.5 Hasil Eksperimen D — Karakteristik Pareto

Plot/archive nondominated, solusi ekstrem/kompromi, karakteristik path dan komposisi wave: **[TBD]**.

Pembahasan trade-off objective dan interpretasi gameplay: **[TBD]**.

## 4.6 Keterbatasan dan validitas

Bahas batas simulator, asumsi parameter, representativitas objective, budget pencarian, variasi seed, metode pembanding, serta validitas eksternal berdasarkan hasil yang benar-benar diperoleh: **[TBD]**.

---

# BAB 5 KESIMPULAN DAN SARAN

> **Menunggu hasil eksperimen.** Bagian ini harus menjawab rumusan masalah berdasarkan data Bab 4, bukan mengulang tujuan sebagai temuan.

## 5.1 Kesimpulan

Kesimpulan akhir dirumuskan untuk menjawab rumusan masalah berdasarkan hasil eksperimen yang telah dianalisis.

1. Kesimpulan tentang representasi dan implementasi: **[TBD]**.
2. Kesimpulan perbandingan metode utama: **[TBD]**.
3. Kesimpulan kontribusi komponen dari ablation: **[TBD]**.
4. Kesimpulan sensitivitas parameter: **[TBD]**.
5. Kesimpulan karakteristik Pareto dan trade-off: **[TBD]**.

## 5.2 Saran

Saran untuk perluasan metode, validasi dengan pemain/desainer, simulator/domain yang lebih realistis, objective tambahan, serta pengujian pada konfigurasi tower dan level lain disusun setelah keterbatasan empiris diketahui: **[TBD]**.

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
3. Kunci seluruh parameter TBD dan selaraskan Bab 3 dengan dokumen rancangan serta spesifikasi sistem.
4. Ganti placeholder Bab 4–5 setelah eksperimen dan analisis selesai.
5. Sesuaikan format akhir dengan panduan institusi atau program studi.
