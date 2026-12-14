# Optimasi Multiobjektif Lintasan dan Komposisi Wave pada Tower Defense dengan Hybrid ACO–GA–NSGA-II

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
    Q -- Ya --> S[Perbandingan algoritma]
    S --> T[Ablation]
    T --> U[Sensitivitas parameter]
    U --> V[Karakteristik Pareto]
    V --> W[Analisis, visualisasi, dan laporan]
```

Flowchart menunjukkan pipeline penelitian dari penetapan environment hingga analisis hasil. Repair menangani kelayakan constraint; kandidat yang berubah setelah repair disimulasikan ulang sebelum objective dihitung.

## 3.2 Lingkungan dan Konfigurasi

Konfigurasi arena, tower, komposisi wave, dan atribut musuh dirangkum pada Tabel 3.1–3.4.

**Tabel 3.1. Arena dan lintasan**

| Komponen          | Rancangan                               |
| ----------------- | --------------------------------------- |
| Grid              | 15 × 15 sel, koordinat 0–14             |
| Spawn             | (0,7)                                   |
| Base              | (14,7)                                  |
| Waypoint internal | 1–12 waypoint; path tidak mengulang sel |
| Bentuk segmen     | Ortogonal dan valid                     |

Tabel 3.1 menetapkan ukuran grid serta titik awal dan akhir lintasan. ACO memilih waypoint langsung dari kandidat sel grid; tidak ada pembagian region atau kewajiban waypoint dari area tertentu. Path terdiri atas Spawn, 1–12 waypoint internal, dan Base. Setiap segmen harus ortogonal dan tidak melewati sel tower. Titik belok menjadi waypoint dan path tidak mengunjungi sel yang sama dua kali.

Skema penempatan tower dilakukan sebelum optimasi path dan komposisi. Sistem menyarankan sembilan posisi—masing-masing tiga Basic, Sniper, dan Splash—menggunakan greedy marginal coverage berdasarkan heatmap jumlah tower dan weighted DPS; pengguna dapat menggeser atau mengganti posisi. Heatmap menggambarkan jangkauan layout tower terhadap peta dan tidak berubah mengikuti path. Sebelum layout dibekukan, validator memastikan tersedia path feasible yang melewati sekurangnya dua sel unik dalam jangkauan setiap tower. Satu sel dapat memenuhi kuota beberapa tower sekaligus. Layout yang lolos validasi dibekukan selama satu campaign.

**Tabel 3.2. Komposisi tower**

| Tipe tower | Jumlah | Parameter serangan                          |
| ---------- | -----: | ------------------------------------------- |
| Basic      |      3 | Range 2; damage 10; 1 shot/detik            |
| Sniper     |      3 | Range 5; damage 30; 0,5 shot/detik          |
| Splash     |      3 | Range 1; damage 8; 0,8 shot/detik; radius 1 |

Tabel 3.2 merangkum jumlah dan statistik serangan ketiga tipe tower. Dalam simulasi, targeting menggunakan First Enemy on Path.

**Tabel 3.3. Komposisi wave dan batch**

| Parameter                        | Rancangan                                       |
| -------------------------------- | ----------------------------------------------- |
| Jumlah wave                      | 5                                               |
| Slot batch per wave              | 3; batch kosong diperbolehkan                   |
| Batas jumlah musuh               | 0–10 per batch; 1–20 per wave; 25–100 per level |
| Interval antar-musuh dalam batch | 1 detik                                         |
| Tipe musuh                       | Basic (B), Fast (F), Tank (T)                   |

Tabel 3.3 menjelaskan struktur level sebagai lima wave, masing-masing memiliki tiga slot batch. Batch kosong diperbolehkan, sedangkan jumlah musuh harus mematuhi batas per batch, per wave, dan total level secara bersamaan. Interval spawn antar-musuh dalam batch adalah satu detik; batch berikutnya dimulai satu detik setelah musuh terakhir batch sebelumnya selesai di-spawn.

**Tabel 3.4. Atribut tipe musuh**

| Tipe  |  HP | Kecepatan | Damage ke Base |
| ----- | --: | --------: | -------------: |
| Basic | 100 |       1,0 |              1 |
| Fast  |  60 |       1,8 |              1 |
| Tank  | 200 |       0,6 |              3 |

Tabel 3.4 memuat atribut yang menentukan ketahanan dan tekanan setiap tipe musuh terhadap Base. Atribut tersebut disimpan dalam konfigurasi agar dapat diubah tanpa mengubah struktur kromosom. Setiap gen batch berupa pasangan tipe dan jumlah, termasuk jumlah nol untuk slot kosong.

## 3.3 Representasi solusi dan struktur kromosom

### Path

`P=[S,W1,...,WK,G]`, dengan endpoint tetap dan batas `1 ≤ K ≤ 12`. ACO memilih sel kandidat grid secara langsung. Segmen harus ortogonal dan valid, tidak melewati sel tower, serta tidak mengulang sel path. Path wajib melewati sekurangnya dua sel unik dalam jangkauan masing-masing tower; satu sel dapat memenuhi kuota beberapa tower sekaligus. ACO mencatat counter tiap tower dan hanya menerima Base sebagai terminal jika semua counter mencapai dua. Path buntu atau yang gagal memenuhi kuota ditolak dan dikonstruksi ulang; layout tower harus lebih dahulu lolos validasi kelayakan path.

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

Gen tipe bersifat kategorikal, sedangkan gen jumlah bersifat integer. Repair deterministik menjaga batas 0–10 musuh per batch, 1–20 per wave, dan 25–100 per level.

Crossover uniform dilakukan pada level blok batch untuk menjaga tipe dan jumlah tetap berpasangan. Mutasi tipe dan jumlah dilakukan pada gen terkait. Constraint dan repair diterapkan secara deterministik.

### Solusi gabungan

`X=(P,C_W)` memuat path dan seluruh kromosom lima wave. ACO dan GA memodifikasi bagian representasi yang berbeda; NSGA-II menyeleksi kandidat level gabungan.

## 3.4 Mekanisme spawn dan simulasi

Interval spawn adalah **1 detik antar-musuh dalam batch**. Batch berikutnya mulai **1 detik setelah** seluruh musuh batch terdahulu selesai di-spawn, tanpa menunggu musuh sebelumnya mati atau tiba di Base. Slot kosong dilewati. Wave baru mulai 5 detik setelah semua musuh wave sebelumnya selesai di-spawn. Fixed timestep 0,1 detik; urutan event adalah spawn, targeting/serangan, damage, gerak, lalu leak. Simulasi berakhir setelah semua musuh terselesaikan, HP Base mencapai 0, atau 600 detik; timeout dicatat beserta musuh yang belum terselesaikan.

Jika \(t^{complete}\_{k,j}\) adalah saat seluruh musuh batch ke-j pada wave ke-k selesai di-spawn, maka:

\[
t^{start}_{k,j+1}=t^{complete}_{k,j},\qquad \Delta t\_{spawn}=1\text{ detik}.
\]

Musuh bergerak kontinu mengikuti path dengan kecepatan tipenya. Tower menggunakan aturan targeting First Enemy on Path, jarak serang Euclidean dari pusat sel, dan proyektil instan. HP Base awal 100, HP minimum 0, dan target objective 20.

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

Dengan \(T_q\) posisi tower ke-q, \(R_q\) jangkauan, dan \(DPS_q\) damage per second. Penjumlahan memakai pusat sel path unik setelah Spawn; `L(P)` adalah panjang Manhattan, sama dengan jumlah sel tersebut pada path tanpa pengulangan. Range Euclidean inklusif; Splash berkontribusi DPS dasar tanpa asumsi jumlah musuh. Exposure geometris mengukur potensi coverage, bukan damage aktual; damage dan kebocoran dicatat oleh simulator.

## 3.6 Algoritma dan operator

### ACO

Semut membangun path dari Spawn melalui kandidat waypoint grid yang dapat dihubungkan dengan segmen ortogonal valid, sambil memperbarui counter sel dalam jangkauan setiap tower. Sel path yang berada dalam beberapa jangkauan dapat menambah counter semua tower tersebut; Base hanya diterima setelah setiap counter mencapai dua. Probabilitas transisi mengikuti bentuk umum `p(i→j) ∝ τ(i,j)^α η(i,j)^β` pada kandidat feasible. Parameter ACO adalah `α=1`, `β=2`, `η=1/(1+d_M(j,G))`, `τ0=1`, dan `ρ=0,2`. **Deposit menggunakan seluruh path feasible nondominated Pareto archive**, dengan archive maksimum 100 dan `Q=1`; deposit tiap path dibagi dengan ukuran archive dan pheromone dibatasi pada `[10^-6,10]`.

Untuk archive \(A_t\), deposit pada koneksi \((i,j)\) dapat ditulis:

\[
\Delta\tau*{ij}(t)=
\sum*{P\in A_t}\frac{Q(P)}{|A_t|}\,\mathbf{1}\big[(i,j)\in P\big],
\]

Dengan \(Q(P)=1\) dan \(A_t\) adalah seluruh path feasible nondominated pada archive, maksimum 100. Pheromone dibatasi pada `[10^-6,10]`.

### GA

GA melakukan uniform crossover level batch dan mutasi tipe/jumlah. Probabilitas crossover adalah 0,8 dan probabilitas mutasi tipe serta jumlah masing-masing 0,1 per blok; mutasi jumlah memilih delta integer dari −3 hingga +3 selain nol. Binary tournament untuk parent selection memakai rank nondominated lebih rendah; bila rank sama, crowding distance lebih tinggi dipilih. Aturan crowded-comparison dapat dinyatakan sebagai:

\[
x\succ\_{cc}y \iff
\big(r(x)<r(y)\big)\lor
\big(r(x)=r(y)\land CD(x)>CD(y)\big),
\]

dengan \(r\) rank nondominated dan \(CD\) crowding distance. Constraint repair harus reproducible.

### NSGA-II dan archive

NSGA-II melakukan nondominated sorting, crowding distance, parent selection berbasis binary tournament, dan elitist survival dari gabungan parent dan offspring. Konfigurasi menggunakan populasi 30, 30 offspring per generasi, 50 generasi, dan batas 1.530 evaluasi per run. Pareto archive memuat maksimum 100 kandidat feasible nondominated dan menjadi sumber path deposit ACO.

### Inisialisasi dan siklus iteratif

Satu individu adalah pasangan lintasan dan komposisi musuh, `X_i=(P_i,CW_i)`. Populasi awal berukuran 30: ACO membangun 30 path dari pheromone awal `τ0=1`, 30 komposisi feasible dibuat acak dengan seed, lalu kedua set dipasangkan satu-ke-satu setelah pengacakan ber-seed. Komposisi tower terdiri atas Basic ×3, Sniper ×3, dan Splash ×3.

Setiap generasi menjalankan tahapan berikut secara berulang.

1. NSGA-II menggunakan populasi yang sudah dievaluasi untuk binary tournament berdasarkan rank dan crowding distance. GA menerapkan crossover blok batch dan mutasi tipe/jumlah pada komposisi musuh untuk menghasilkan offspring composition.
2. ACO membangun 30 path baru dari koneksi kandidat yang feasible dengan pheromone saat ini. Path dipasangkan satu-ke-satu dengan 30 komposisi offspring setelah seeded shuffle. Crossover/mutasi path tidak diasumsikan; variasi path berasal dari konstruksi ACO yang dipandu pheromone dan seleksi survivor berbasis objective.
3. Constraint diperiksa sebelum simulasi. Kandidat yang melanggar batas tetapi dapat diperbaiki boleh melalui repair deterministik yang hanya memulihkan feasibility; jika repair gagal, kandidat ditolak dan dibuat ulang. Path yang dibangun ACO tetap harus divalidasi terhadap endpoint, waypoint, ortogonalitas, dan sel tower.
4. Setiap kandidat final yang valid disimulasikan satu kali. Kedua objective dihitung dari versi kandidat yang sama: `f1=|H_f-20|` menggunakan hasil simulasi dan `f2=-E(P)` menggunakan path final. Jika ada perubahan kandidat setelah tahap ini, kandidat wajib disimulasikan dan dievaluasi ulang.
5. NSGA-II melakukan environmental selection dari gabungan parent dan offspring untuk membentuk populasi generasi berikutnya. Archive nondominated diperbarui, lalu pheromone menguap dan menerima deposit dari path dalam Pareto archive.
6. Siklus berulang hingga batas 1.530 evaluasi atau 50 generasi tercapai.

Dengan demikian, iterasi GA/NSGA-II berada pada pembentukan offspring dan pemilihan survivor antargenerasi, sementara ACO berulang kali mengonstruksi path dengan panduan pheromone yang diperbarui. Objective tidak dihitung sebelum dan sesudah simulasi sebagai dua pemeriksaan terpisah: simulasi menghasilkan `H_f`, kemudian objective dinilai pada kandidat final. Karena `f1` meminimalkan deviasi dari HP target 20, formulasi ini mencari hasil mendekati target tersebut; ia tidak menyatakan bahwa setiap path hasil repair pasti lebih sulit. Kesulitan atau trade-off tampak dari nilai objective dan seleksi populasi.

## 3.7 Rancangan Eksperimen

Penelitian terdiri atas empat eksperimen untuk mengevaluasi komponen secara individual dan dalam hybrid, membandingkan metode, mengukur pengaruh parameter, serta menganalisis trade-off solusi. Kontribusi komponen diperiksa melalui perbandingan hybrid penuh dengan varian ablation.

**Tabel 3.5. Rancangan eksperimen**

| Eksperimen | Fokus                        | Metode atau varian                                                           | Evaluasi utama                                                     |
| ---------- | ---------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1          | Perbandingan algoritma utama | Random Search + Pareto filtering; NSGA-II; SPEA2; hybrid ACO–GA–NSGA-II      | HV, IGD, GD, spread/spacing, feasibility, jumlah evaluasi, runtime |
| 2          | Ablation study               | Hybrid penuh; tanpa ACO; tanpa GA; tanpa NSGA-II                             | Perubahan kualitas, keragaman, dan feasibility terhadap hybrid     |
| 3          | Sensitivitas parameter       | Ukuran populasi/generasi, operator GA, parameter ACO, dan batas representasi | Respons metrik terhadap perubahan parameter                        |
| 4          | Karakteristik Pareto         | Himpunan solusi nondominated                                                 | Trade-off objective dan karakteristik lintasan serta wave          |

Pada perbandingan algoritma, seluruh metode menggunakan environment, constraint, seed, dan budget evaluasi simulator yang sama.

**Tabel 3.6. Varian ablation**

| Varian        | Komponen aktif   | Pengganti komponen yang dihilangkan                            |
| ------------- | ---------------- | -------------------------------------------------------------- |
| Hybrid penuh  | ACO, GA, NSGA-II | —                                                              |
| Tanpa ACO     | GA, NSGA-II      | Path feasible acak                                             |
| Tanpa GA      | ACO, NSGA-II     | Komposisi batch acak                                           |
| Tanpa NSGA-II | ACO, GA          | Weighted sum dengan bobot 0,5/0,5 dan objective ternormalisasi |

Setiap varian dibandingkan dengan hybrid pada seed dan batas evaluasi yang sama.

**Tabel 3.7. Rentang parameter yang diuji**

| Parameter                    | Nilai yang diuji                                   |
| ---------------------------- | -------------------------------------------------- |
| Ukuran populasi              | 20, 30, 50 dengan budget hingga 1.530 evaluasi     |
| Probabilitas crossover batch | 0,6; 0,8; 0,9                                      |
| Probabilitas mutasi tipe     | 0,05; 0,1; 0,2                                     |
| Probabilitas mutasi jumlah   | 0,05; 0,1; 0,2                                     |
| ACO α                        | 0,5; 1,0; 2,0                                      |
| ACO β                        | 1,0; 2,0; 3,0                                      |
| Laju evaporasi ACO ρ         | 0,1; 0,2; 0,4                                      |
| Batas waypoint/count         | Waypoint 1–12; batch 0–10, wave 1–20, total 25–100 |

Grid sensitivitas menggunakan one-factor-at-a-time dengan budget hingga 1.530 evaluasi/run. Interval spawn satu detik tidak divariasikan.

Analisis melaporkan HV, IGD, GD, spacing, runtime, jumlah evaluasi, dan feasibility. Karakteristik solusi Pareto dijelaskan melalui trade-off objective dan contoh lintasan serta komposisi wave.

## 3.8 Pengumpulan dan analisis data

Setiap run menyimpan konfigurasi dan versi, metode/varian, seed, budget evaluasi, log kandidat/objective, constraint/repair, feasibility, runtime, diagnostik simulator, dan archive akhir. Hasil diringkas dengan arah minimisasi objective yang konsisten; metrik multiobjektif dihitung terhadap reference point atau front referensi yang dinyatakan.

## 3.9 Reproduksibilitas

Eksperimen dijalankan dengan seed 42 dan batas hingga 1.530 evaluasi per run. Konfigurasi utama menggunakan populasi 30, arsip 100, ACO dengan α=1, β=2, ρ=0,2, dan GA dengan probabilitas crossover 0,8 serta mutasi tipe dan jumlah masing-masing 0,1. Reference point HV/IGD/GD adalah (81, 1); setiap run mencatat parameter, hasil objective, feasibility, diagnostik simulasi, dan archive akhir.

---

# BAB 4 HASIL DAN PEMBAHASAN

## 4.1 Perbandingan Algoritma

Empat metode dibandingkan pada seed 42 dengan batas 1.530 evaluasi per run: Random Search + Pareto filtering, NSGA-II, SPEA2, dan hybrid ACO–GA–NSGA-II. Front referensi dipool dari seluruh arsip perbandingan. Metrik yang digunakan adalah HV, IGD, GD, spacing, feasibility, dan runtime; seluruh metode mencapai feasibility 1,000.

**Tabel 4.1. Hasil perbandingan algoritma (seed 42, batas 1.530 evaluasi)**

| Metode                 |    HV ↑ | IGD ↓ |   GD ↓ | Spacing ↓ | Feasibility | Runtime (s) |
| ---------------------- | ------: | ----: | -----: | --------: | ----------: | ----------: |
| Random Search + Pareto | 3112.60 | 4.327 | 20.241 |    19.676 |       1.000 |       63.80 |
| NSGA-II                | 3141.30 | 4.159 |  5.117 |     4.614 |       1.000 |      110.06 |
| SPEA2                  | 3173.78 | 4.257 |  9.107 |     4.381 |       1.000 |      104.73 |
| Hybrid ACO–GA–NSGA-II  | 3365.06 | 0.000 |  0.000 |     0.000 |       1.000 |      173.82 |

**Tabel 4.2. Perbandingan HV terhadap hybrid**

| Baseline               | Hybrid menang | Baseline menang | Seri | ΔHV (hybrid−baseline) |
| ---------------------- | ------------: | --------------: | ---: | --------------------: |
| Random Search + Pareto |             1 |               0 |    0 |               +252.47 |
| NSGA-II                |             1 |               0 |    0 |               +223.77 |
| SPEA2                  |             1 |               0 |    0 |               +191.28 |

![Gambar 4.1. Front Pareto per metode (arsip dipool)](../artifacts/figures/A_fronts.png)

![Gambar 4.2. Hypervolume per metode](../artifacts/figures/A_hypervolume.png)

![Gambar 4.3. IGD per metode](../artifacts/figures/A_igd.png)

![Gambar 4.4. Runtime per metode (jumlah evaluasi sama)](../artifacts/figures/A_runtime.png)

Pada run yang dilaporkan, hybrid mencatat HV tertinggi (3365.06). IGD dan GD bernilai nol karena front hybrid berimpit dengan front referensi yang dipool dari arsip perbandingan; hasil ini bukan validasi independen terhadap kualitas front. Selisih HV hybrid terhadap SPEA2, NSGA-II, dan Random Search masing-masing sekitar 191, 224, dan 252. Random Search memiliki runtime terendah (63,80 detik), sedangkan hybrid tertinggi (173,82 detik), pada jumlah evaluasi yang sama. Data tidak memisahkan waktu konstruksi path, operasi algoritma, dan simulasi sehingga penyebab perbedaan runtime belum dapat ditentukan. Hasil satu run ini bersifat deskriptif dan belum menunjukkan keunggulan yang stabil atau signifikan.

## 4.2 Ablation Study

Empat varian dijalankan pada seed 42 dengan batas 1.530 evaluasi. Varian tanpa ACO menggunakan path feasible acak, varian tanpa GA menggunakan batch acak, dan varian tanpa NSGA-II menggunakan weighted sum (`0.5/0.5`, skala `f1/80`, `1+f2/94.2`). Front referensi dipool dari arsip ablation.

**Tabel 4.3. Hasil ablation (seed 42, batas 1.530 evaluasi)**

| Varian                    |    HV ↑ | IGD ↓ |   GD ↓ | Spacing ↓ | Feasibility | Runtime (s) |
| ------------------------- | ------: | ----: | -----: | --------: | ----------: | ----------: |
| Hybrid (full)             | 3365.06 | 0.563 |  1.521 |     0.000 |       1.000 |      162.29 |
| No ACO (random path)      | 3141.30 | 4.432 |  5.868 |     4.614 |       1.000 |       83.38 |
| No GA (random batches)    | 3297.16 | 4.318 | 17.008 |     6.192 |       1.000 |       93.14 |
| No NSGA-II (weighted sum) | 3366.19 | 0.000 |  0.000 |     0.000 |       1.000 |      159.07 |

**Tabel 4.4. Selisih hasil ablation terhadap hybrid penuh**

| Varian                    | Pengganti                           |     ΔHV |   ΔIGD | Δruntime (s) |
| ------------------------- | ----------------------------------- | ------: | -----: | -----------: |
| No ACO (random path)      | random feasible path + GA + NSGA-II | −223.77 | +3.869 |       −78.91 |
| No GA (random batches)    | ACO + random batches + NSGA-II      |  −67.91 | +3.755 |       −69.15 |
| No NSGA-II (weighted sum) | ACO + GA + weighted-sum selection   |   +1.13 | −0.563 |        −3.22 |

Delta dihitung sebagai nilai ablation dikurangi nilai hybrid. Untuk HV, nilai positif lebih baik; untuk IGD, nilai negatif lebih baik. Runtime menunjukkan perbedaan waktu komputasi.

![Gambar 4.5. Hypervolume pada ablation](../artifacts/figures/B_hypervolume.png)

![Gambar 4.6. IGD pada ablation](../artifacts/figures/B_igd.png)

Pada hasil yang diperoleh, varian tanpa ACO mencatat penurunan HV terbesar (−223,77) dan kenaikan IGD (+3,869). Varian tanpa GA juga memiliki HV lebih rendah (−67,91) dan IGD/GD lebih tinggi daripada hybrid. Pola ini menunjukkan perubahan kualitas front setelah komponen dihilangkan, tetapi satu run belum cukup untuk mengukur kontribusinya secara stabil. Varian tanpa NSGA-II memperoleh HV 1,13 lebih tinggi daripada hybrid dan IGD nol terhadap front referensi ablation. Karena referensi dibentuk dari arsip hasil yang dibandingkan dan weighted sum hanya memakai satu preferensi skalar, hasil tersebut tidak membuktikan bahwa weighted sum secara umum lebih baik.

## 4.3 Sensitivitas Parameter

Analisis one-factor-at-a-time menggunakan seed 42 dan batas 1.530 evaluasi per run. Faktor yang diuji meliputi ukuran populasi, probabilitas crossover dan mutasi, serta parameter α, β, dan ρ pada ACO. Interval spawn satu detik dipertahankan.

**Tabel 4.5. Hasil sensitivitas (seed 42)**

| Faktor      | Nilai |    HV ↑ | IGD ↓ | Evaluasi terpakai | Generasi | Feasibility |
| ----------- | ----: | ------: | ----: | ----------------: | -------: | ----------: |
| population† |    20 | 3366.19 | 0.000 |              1020 |       50 |       1.000 |
| population† |    30 | 3365.06 | 0.563 |              1530 |       50 |       1.000 |
| population† |    50 | 3365.29 | 0.903 |              1530 |       30 |       1.000 |
| crossover   |   0.6 | 3365.63 | 0.563 |              1530 |       50 |       1.000 |
| crossover   |   0.8 | 3365.06 | 0.563 |              1530 |       50 |       1.000 |
| crossover   |   0.9 | 3364.16 | 1.000 |              1530 |       50 |       1.000 |
| mut_type    |  0.05 | 3365.66 | 0.526 |              1530 |       50 |       1.000 |
| mut_type    |   0.1 | 3365.06 | 0.563 |              1530 |       50 |       1.000 |
| mut_type    |   0.2 | 3361.73 | 1.000 |              1530 |       50 |       1.000 |
| mut_count   |  0.05 | 3333.43 | 0.789 |              1530 |       50 |       1.000 |
| mut_count   |   0.1 | 3365.06 | 0.563 |              1530 |       50 |       1.000 |
| mut_count   |   0.2 | 3366.19 | 0.000 |              1530 |       50 |       1.000 |
| aco_alpha   |   0.5 | 3364.78 | 1.000 |              1530 |       50 |       1.000 |
| aco_alpha   |   1.0 | 3365.06 | 0.563 |              1530 |       50 |       1.000 |
| aco_alpha   |   2.0 | 3295.05 | 2.150 |              1530 |       50 |       1.000 |
| aco_beta    |   1.0 | 3362.13 | 2.000 |              1530 |       50 |       1.000 |
| aco_beta    |   2.0 | 3365.06 | 0.563 |              1530 |       50 |       1.000 |
| aco_beta    |   3.0 | 3330.71 | 1.075 |              1530 |       50 |       1.000 |
| aco_rho     |   0.1 | 3366.19 | 0.000 |              1530 |       50 |       1.000 |
| aco_rho     |   0.2 | 3365.06 | 0.563 |              1530 |       50 |       1.000 |
| aco_rho     |   0.4 | 3328.09 | 1.274 |              1530 |       50 |       1.000 |

† **Faktor population bukan efek populasi terisolasi.** Budget hanya menjadi batas atas, sedangkan jumlah offspring per generasi sama dengan ukuran populasi (`n = min(mu, sisa budget)`). Akibatnya ketiga baris mencampur ukuran populasi, jumlah generasi efektif, dan utilisasi budget:

| Population | Evaluasi awal |            Generasi | Evaluasi terpakai |        Sisa budget |
| ---------: | ------------: | ------------------: | ----------------: | -----------------: |
|         20 |            20 | 50 (batas generasi) |              1020 | 510 tidak terpakai |
|         30 |            30 |                  50 |              1530 |                  0 |
|         50 |            50 |   30 (budget habis) |              1530 |                  0 |

Baris population 20 mencapai HV 3366.19 dengan hanya 1020 evaluasi, sedangkan population 50 memakai 1530 evaluasi dalam 30 generasi; keduanya tidak sebanding secara budget. Karena itu baris population harus dibaca sebagai trade-off populasi–generasi–utilisasi budget, bukan sebagai bukti bahwa ukuran populasi tertentu lebih baik.

![Gambar 4.7. Respons hypervolume terhadap nilai faktor](../artifacts/figures/C_hypervolume.png)

![Gambar 4.8. Respons IGD terhadap nilai faktor](../artifacts/figures/C_igd.png)

Semua konfigurasi yang dilaporkan memiliki feasibility 1,000. Pada konfigurasi yang diuji, α=2,0 menghasilkan HV terendah di antara nilai α (3295,05), sedangkan ρ=0,4 menghasilkan HV lebih rendah daripada nilai ρ lainnya (3328,09). Mutasi tipe 0,2 juga memiliki HV lebih rendah daripada dua nilai lainnya. Sebaliknya, ρ=0,1 dan mutasi jumlah 0,2 mencatat HV sedikit lebih tinggi daripada konfigurasi acuan. Perbandingan ukuran populasi mencampur ukuran populasi, jumlah generasi, dan evaluasi terpakai: population 20 berhenti pada batas 50 generasi setelah 1.020 evaluasi, sedangkan population 30 dan 50 memakai 1.530 evaluasi dengan jumlah generasi berbeda. Hasil tersebut menunjukkan trade-off pencarian di bawah batas budget, bukan efek populasi terisolasi. Rancangan OFAT tidak mengukur interaksi antarparameter.

## 4.4 Karakteristik Pareto

Analisis ini menggunakan arsip hybrid dari perbandingan algoritma, yang memuat tiga solusi objektif berbeda dan dua titik nondominated. Tidak ada simulasi tambahan.

**Tabel 4.6. Ringkasan front Pareto hybrid**

| Metrik                        |   Nilai |
| ----------------------------- | ------: |
| Run hybrid dipool             |       1 |
| Titik objektif berbeda (pool) |       3 |
| Ukuran front nondominated     |       2 |
| Hypervolume (ref 81.0, 1.0)   | 3365.06 |
| Spacing                       |   0.000 |

**Tabel 4.7. Solusi representatif**

| Solusi                      | f1 = abs(HP−20) ↓ | E(P) ↑ | f2 = −E(P) ↓ | HP akhir | Panjang path | Waypoint internal | B/F/T    | Spawned | Killed | Leaked | Durasi (s) | End       |
| --------------------------- | ----------------: | -----: | -----------: | -------: | -----------: | ----------------: | -------- | ------: | -----: | -----: | ---------: | --------- |
| min_f1 (HP terdekat target) |              0.00 | 39.995 |      −39.995 |     20.0 |           38 |                 9 | 24/12/54 |      90 |     60 |     30 |      158.4 | completed |
| min_f2 (E(P) tertinggi)     |              2.00 | 40.558 |      −40.558 |     18.0 |           38 |                11 | 23/9/56  |      88 |     56 |     32 |      162.4 | completed |

Objective yang dioptimasi adalah minimisasi `f1` dan `f2 = −E(P)`; keduanya lebih kecil lebih baik. Exposure `E(P)` dilaporkan positif untuk pembacaan intuitif dan nilainya sama dengan `−f2`.

Path (min_f1): `(0,7)-(12,7)-(12,4)-(11,4)-(11,5)-(7,5)-(7,6)-(6,6)-(6,3)-(14,3)-(14,7)`.
Path (min_f2; E(P) tertinggi): `(0,7)-(12,7)-(12,4)-(11,4)-(11,5)-(7,5)-(7,6)-(6,6)-(6,3)-(13,3)-(13,5)-(14,5)-(14,7)`.

![Gambar 4.9. Front Pareto hybrid](../artifacts/figures/D_pareto_front.png)

**Visualisasi solusi representatif dari arsip seed 42.**

![Gambar 4.10. Solusi min_f1 (HP tepat target; f1=0.00, E(P)=39.995, f2=−39.995)](../artifacts/figures/D_min_f1.png)

![Gambar 4.11. Solusi min_f2 (exposure tertinggi; f1=2.00, E(P)=40.558, f2=−40.558)](../artifacts/figures/D_min_f2.png)

Arsip hybrid menghasilkan dua titik nondominated. Solusi min_f1 mencapai HP Base 20 dengan E(P)=39,995 (`f2=−39,995`). Solusi dengan E(P) tertinggi menaikkan exposure sebesar 0,563 (`f2=−40,558`), tetapi HP Base menjadi 18 sehingga deviasi target meningkat dari 0 menjadi 2. Kedua komposisi memuat 54 dan 56 Tank, dan kedua path memiliki panjang 38 sel. Exposure mengukur potensi cakupan geometris dari DPS nominal, bukan damage aktual; hasilnya dibaca bersama HP akhir, jumlah musuh terbunuh atau bocor, dan durasi. Dua titik ini menggambarkan trade-off yang ditemukan pada run tersebut. Spacing nol pada front yang hanya terdiri atas dua titik tidak menunjukkan bahwa sebaran Pareto telah terkarakterisasi secara menyeluruh.

---

# BAB 5 KESIMPULAN DAN SARAN

## 5.1 Kesimpulan

Penelitian ini merumuskan level Tower Defense sebagai solusi gabungan lintasan waypoint ortogonal dan komposisi musuh dalam lima wave, dengan constraint lintasan dan batch serta kuota lintasan melewati sedikitnya dua sel dalam jangkauan setiap tower. Pada hasil perbandingan dengan seed 42 dan batas 1.530 evaluasi, hybrid ACO–GA–NSGA-II mencatat HV tertinggi (3365.06), diikuti SPEA2 (3173.78), NSGA-II (3141.30), dan Random Search (3112.60); runtime hybrid juga paling tinggi (173,82 detik). Nilai IGD/GD hybrid nol karena front referensi mencakup arsip hybrid, sehingga hasilnya tidak menjadi ukuran kualitas absolut.

Pada ablation, penghilangan ACO dan GA berkaitan dengan HV lebih rendah dan IGD lebih tinggi, sedangkan weighted sum tanpa NSGA-II memiliki HV sedikit lebih tinggi dalam hasil yang diamati. Sensitivitas menunjukkan penurunan HV pada α=2,0 dan ρ=0,4, sementara perbandingan ukuran populasi dipengaruhi jumlah generasi dan evaluasi yang terpakai. Front hybrid memuat dua solusi nondominated: satu mencapai HP Base 20 dengan exposure 39,995, sedangkan solusi ber-exposure 40,558 berakhir pada HP 18. Hasil tersebut menggambarkan trade-off antara kedekatan HP terhadap target dan exposure lintasan pada konfigurasi yang diuji.

## 5.2 Saran

Penelitian selanjutnya disarankan menjalankan replikasi multi-seed dengan protokol statistik yang ditetapkan sebelum analisis, menyamakan utilisasi budget saat membandingkan ukuran populasi, serta memperluas pengujian ke beberapa peta dan layout tower. Analisis front dapat dilengkapi dengan indikator sebaran yang sesuai dan diagnostik gameplay seperti durasi, fairness, variasi damage, serta efek area Splash; validasi melalui playtest atau penilaian desainer dapat dilakukan ketika sistem diterapkan pada engine permainan.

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
