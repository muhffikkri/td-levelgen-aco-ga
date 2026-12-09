# Laporan Hasil Pilot — TD Level Generator (ACO–GA–NSGA-II)

> **⚠ SUPERSEDED (2026-12-09).** Angka pada laporan ini dihasilkan **sebelum**
> realignment engine ke preset `pilot-v0.1` (8 tower, aturan monotone-east,
> budget 300, seed 0–4, reference point `(120, 5)`). Setelah commit realignment,
> konfigurasi tower/path/ACO/GA berubah, sehingga artefak A–D di bawah **tidak
> lagi merepresentasikan kode saat ini** dan wajib diregenerasi sebelum dikutip.
> Preset aktif ada di `engine/configs/frozen_config.json`; gate acceptance dan
> paritas terbaru ada di `artifacts/verification/`.

> Status: **pilot / asumsi sementara**. Laporan ini hanya menyimpulkan hasil yang
> benar-benar terukur pada artefak di `artifacts/`. Nilai yang belum disahkan
> ditandai **TBD**, dan nilai operasional yang dipilih untuk menjalankan pilot
> ditandai **asumsi sementara**. Dokumen spesifikasi (`spec/`) tidak diubah.

- Sumber kode (snapshot tanpa artefak): commit `1ad1a85` (`main`), termasuk
  perbaikan `f181a2f` — lihat `artifacts/verification/code-version.json`.
- Fingerprint konfigurasi beku: `e9bd3d3a26994508`.
- Versi prototipe: `0.1.0`; status konfigurasi: `pilot-temporary-assumptions`.

---

## 1. Ringkasan eksekutif

1. **Prototipe HTML dan engine Python selesai dan konsisten.** 66 unit test Python
   lulus, 8/8 kasus paritas HTML/Python lulus (atol `1e-6`), dan 12/12 smoke check
   prototipe lulus. Semua gate acceptance berstatus **PASS**
   (`artifacts/verification/acceptance-report.md`).
2. **Hybrid ACO–GA–NSGA-II mengungguli ketiga pembanding pada hypervolume dan IGD.**
   Pada 5 seed yang sama, hybrid menang HV di **5/5 seed** terhadap Random Search,
   NSGA-II, dan SPEA2 (selisih rata-rata HV `+331.77`, `+356.34`, `+392.01`).
3. **ACO adalah komponen paling berpengaruh** pada ablation: menghapus ACO
   menurunkan HV `−356.34` dan menaikkan IGD `+3.05`. Menghapus GA (`−48.51`)
   dan mengganti NSGA-II dengan weighted-sum (`−73.51`) lebih kecil pengaruhnya.
4. **Sensitivitas parameter belum konklusif.** Grid C hanya memakai 2 seed; variasi
   antar-konfigurasi umumnya berada dalam ±1 simpangan baku, sehingga hanya
   dilaporkan sebagai tren pilot, bukan rekomendasi parameter final.
5. **Front Pareto yang ditemukan tipis.** Menggabungkan 5 arsip hybrid menghasilkan
   16 titik objek berbeda tetapi hanya **2 solusi nondominated**. Ini keterbatasan
   keragaman yang harus diperbaiki sebelum studi formal.

Ringkasan ini tidak memakai uji inferensial; uji statistik, effect size, dan
koreksi perbandingan berganda masih **TBD** menurut `spec/experiments.md`.

---

## 2. Status keputusan

### 2.1 Dikonfirmasi (tidak diubah)

| Keputusan | Nilai |
| --- | --- |
| Spawn / Base | `S = (0, 7)`, `G = (14, 7)` pada grid 15×15 (indeks 0–14) |
| Interval spawn dalam batch | `1.0 s` |
| Awal batch berikutnya | Setelah **semua** musuh batch sebelumnya selesai di-spawn; tidak menunggu mati/bocor |
| Deposit pheromone | Dari **path nondominated di arsip Pareto** |
| Region makro | Boleh kosong; tidak wajib satu tower per region |

### 2.2 Baseline dari catatan percakapan (belum disahkan formal)

3×3 region berukuran 5×5; roster Basic ×2, Sniper ×3, Splash ×3; 5 wave × 3 slot
batch; musuh B/F/T dengan HP/kecepatan/base-damage `100/1.0/1`, `60/1.8/1`,
`350/0.6/3`; dua objective minimisasi `f1 = |base_hp_final − 20|`, `f2 = −exposure`.

### 2.3 Asumsi sementara pilot

| Area | Nilai operasional | Alasan | Dampak / cara meninjau ulang |
| --- | --- | --- | --- |
| Koordinat tower | Heuristik deterministik: 400 sampel path feasible ber-seed → heatmap cakupan → greedy DPS-weighted dengan penjaga feasibility; dibekukan di `frozen_config.json` | Kriteria penempatan TBD; harus konstan antar-run | Koordinat: t1 sniper (11,7), t2 splash (1,8), t3 basic (5,7), t4 sniper (13,10), t5 splash (13,4), t6 basic (9,4), t7 sniper (9,10), t8 splash (4,4) |
| Statistik tower | Basic 10 dmg / range 2.0 / rate 1.0; Sniper 35 / 3.5 / 0.5; Splash 15 / 1.8 / 0.8 / radius 1.0; hitscan | Butuh angka konkret; range pendek agar exposure tetap diskriminatif | Memengaruhi kedua objective secara langsung |
| Batas waypoint | `K_min = 0`, `K_max = 10` waypoint internal | Membatasi genom path | Naikkan `K_max` jika mendekati saturasi |
| Ruang path | Tangga ortogonal **monoton ke timur**; self-intersection/revisit ditolak; sel tower memblokir | Menjamin path dapat dikonstruksi dan validasi murah | **Keterbatasan:** mengecualikan detour ke barat/utara |
| Jumlah batch | `0–10` per slot; total musuh `10–100` | Batas genom GA | Diperbaiki oleh repair GA |
| Transisi batch / gap wave | `1.0 s` / `3.0 s` | Kadens spawn kontinu | Gap wave TBD |
| Timestep / timeout / early stop | `dt = 0.2 s`; timeout `600 s`; berhenti saat HP ≤ 0 | Biaya vs akurasi | Hanya memengaruhi kasus ekstrem |
| Targeting / overkill / splash | First-enemy-on-path (tie: id terendah); overkill dibuang; splash penuh ke semua musuh dalam radius | Deterministik dan mudah dicerminkan di JS | Perubahan memerlukan regenerasi paritas |
| Exposure | Rata-rata cakupan single-target berbobot DPS pada sampel midpoint langkah `0.25` sel, dinormalisasi panjang path; splash diabaikan | Objective geometris tidak boleh disamakan dengan damage aktual | Perubahan memerlukan regenerasi paritas |
| Parameter algoritma | Populasi 20, semut ACO 20, α=1, β=2, ρ=0.2, q=1, crossover GA 0.8, mutasi tipe 0.05, mutasi count 0.1, arsip ≤200 | Default pilot yang wajar | Diuji di Eksperimen C |
| Budget / seed pilot | A–B: 300 evaluasi × 5 seed; C: 240 × 2 seed | Benchmark ≈20 ms/evaluasi | **TBD:** jumlah seed & budget final |

### 2.4 TBD yang masih terbuka

- Uji statistik, effect size, alpha, dan koreksi perbandingan berganda.
- Jumlah seed dan budget evaluasi final.
- Konfirmasi reference front/point final.
- Daftar metode pembanding dan pengganti ablation final.
- Grid sensitivitas final dan kriteria kecukupan hasil.
- Kriteria pemilihan tower dan koordinat final.

---

## 3. Lingkungan dan versi

| Item | Nilai |
| --- | --- |
| OS | Windows-11-10.0.26300-SP0 |
| Python | 3.14.6 |
| Node.js | v24.17.0 |
| matplotlib | 3.11.2 |
| Config fingerprint | `e9bd3d3a26994508` |
| Prototipe / status config | `0.1.0` / `pilot-temporary-assumptions` |
| Commit sumber | `1ad1a85` (fix crossover `f181a2f`) |

Dicatat otomatis di `artifacts/experiments/*/meta.json` dan
`artifacts/verification/code-version.json`.

---

## 4. Prototipe HTML dan engine Python

### 4.1 Engine Python (`engine/td_levelgen/`)

Modul terpisah: `domain`, `config`, `path` (PathSpace + exposure + validator),
`simulator`, `objectives`, `aco`, `ga`, `nsga2`, `spea2`, `archive`, `evaluator`,
`algorithms`, `metrics`. Simulator deterministik berbasis tick; `dt = 0.2 s`.

### 4.2 Prototipe HTML (`prototype/`)

`index.html`, `styles.css`, `app.js` (UI), `sim-core.js` (mirror JS yang
paritas-verified), `config.js` (hasil ekspor konfigurasi beku).

Fitur: grid 15×15, batas region 3×3, 8 tower + radius, path/waypoint yang dapat
diedit (klik untuk membangun path monoton-timur, undo/clear/canonical/random),
editor wave 5×3 dengan count 0–10 (slot kosong dilewati), simulasi animasi dari
trace, panel objective/diagnostik, serta impor/ekspor JSON.

Menjalankan:

```powershell
# Opsi 1: buka langsung
start prototype/index.html
# Opsi 2: server statis (disarankan)
python -m http.server 8000
# lalu buka http://localhost:8000/prototype/
```

Catatan kejujuran: UI browser diperiksa secara struktural (ID/event cocok dengan
`index.html`) dan inti aturannya diuji headless; pada lingkungan ini tidak ada
browser grafis untuk klik manual end-to-end. Ini tercatat sebagai keterbatasan.

---

## 5. Desain eksperimen

| Eksperimen | Metode/varian | Seed | Budget/run | Jumlah run | Total evaluasi |
| --- | --- | --- | ---: | ---: | ---: |
| A — perbandingan | random, nsga2, spea2, hybrid | 0–4 | 300 | 20 | 6.000 |
| B — ablation | hybrid_full, no_aco, no_ga, no_nsga2 | 0–4 | 300 | 20 | 6.000 |
| C — sensitivitas | 21 konfigurasi (7 faktor × 3 nilai) | 0–1 | 240 | 42 | 10.080 |
| D — karakteristik Pareto | reuse arsip hybrid A | 0–4 | — | 0 run baru | 0 |

- **Reference point** (ditetapkan sebelum analisis): `(f1, f2) = (120, 5)`.
  Nilai ini lebih buruk dari seluruh titik yang mungkin teramati (f1 ∈ [0, 80],
  f2 ≤ 0 karena exposure ≥ 0), sehingga valid sebagai titik referensi HV.
- **Reference front** per suite: gabungan titik nondominated dari seluruh arsip
  suite (proxy pilot terhadap front sebenarnya). Ukuran front A = 2 titik.
- Metrik: HV, IGD, GD, spacing, spread, ukuran front, feasibility, runtime,
  evaluasi, serta `best_f1`/`best_f2`. Semua objective diminimisasi.
- Budget sama **di dalam** setiap perbandingan; A/B dan C memakai budget berbeda,
  sehingga HV antar-eksperimen tidak boleh dibandingkan langsung.
- Dataset mentah, konfigurasi ter-resolve, dan metrik per-run disimpan di
  `artifacts/experiments/<suite>/` (`raw/`, `runs.csv`, `summary.csv`,
  `config.json`, `meta.json`).

### 5.1 Catatan implementasi penting

Saat pilot pertama, parameter `ga_crossover` belum benar-benar dipakai sehingga
tiga nilai crossover menghasilkan angka identik. Perbaikan diterapkan
(`f181a2f`), lalu **seluruh Eksperimen A–D dijalankan ulang** dari awal agar
semua hasil konsisten dengan kode yang dilaporkan.

---

## 6. Eksperimen A — perbandingan algoritma

Sumber: `artifacts/experiments/A_algorithm_comparison/summary.csv`,
`analysis.md`.

| Metode | HV mean ± sd | IGD mean ± sd | GD mean | Spacing mean | Feasibility | Runtime (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Random Search + Pareto | 3858.51 ± 79.39 | 5.467 ± 0.849 | 17.127 | 6.454 | 1.000 | 11.17 |
| NSGA-II | 3833.94 ± 100.92 | 4.826 ± 1.075 | 9.822 | 4.437 | 1.000 | 15.51 |
| SPEA2 | 3798.27 ± 148.70 | 4.661 ± 1.019 | 9.467 | 3.552 | 1.000 | 14.19 |
| **Hybrid ACO–GA–NSGA-II** | **4190.28 ± 29.81** | **1.888 ± 0.919** | **5.444** | **1.706** | 1.000 | 12.08 |

Perbandingan HV per seed terhadap hybrid:

| Pembanding | Hybrid menang | Pembanding menang | Seri | Selisih HV rata-rata |
| --- | ---: | ---: | ---: | ---: |
| Random Search + Pareto | 5 | 0 | 0 | +331.77 |
| NSGA-II | 5 | 0 | 0 | +356.34 |
| SPEA2 | 5 | 0 | 0 | +392.01 |

Interpretasi (deskriptif): hybrid memberi HV tertinggi, variansi HV terkecil,
IGD/GD terendah, dan spacing paling rapat. Menariknya, Random Search setara
NSGA-II/SPEA2 pada HV, tetapi GD-nya jauh lebih buruk (17.13) dan spacing-nya
paling lebar (6.45) — arsipnya kurang terdistribusi. Runtime hybrid tidak lebih
lambat dari baseline NSGA-II/SPEA2 pada run ini; perbedaan runtime tidak diuji
secara statistik dan bergantung pada mesin tunggal.

![HV per metode](artifacts/figures/A_hypervolume.png)
![IGD per metode](artifacts/figures/A_igd.png)
![Runtime per metode](artifacts/figures/A_runtime.png)
![Front gabungan per metode](artifacts/figures/A_fronts.png)

---

## 7. Eksperimen B — ablation

Sumber: `artifacts/experiments/B_ablation/summary.csv`, `ablation_deltas.json`.

| Varian | Pengganti operasional | HV mean ± sd | IGD mean | ΔHV vs penuh | ΔIGD vs penuh |
| --- | --- | ---: | ---: | ---: | ---: |
| Hybrid penuh | ACO + GA + NSGA-II | 4190.28 ± 29.81 | 1.905 | — | — |
| Tanpa ACO | random feasible path + GA + NSGA-II | 3833.94 ± 100.92 | 4.959 | **−356.34** | +3.054 |
| Tanpa GA | ACO + batch acak + NSGA-II | 4141.77 ± 52.32 | 2.679 | −48.51 | +0.774 |
| Tanpa NSGA-II | ACO + GA + weighted-sum (w=0.5/0.5, skala 80/30) | 4116.76 ± 122.94 | 1.800 | −73.51 | −0.105 |

Interpretasi: urutan kontribusi terhadap HV adalah **ACO ≫ NSGA-II > GA**. Varian
`no_aco` identik secara operasional dengan baseline NSGA-II di Eksperimen A
(kode yang sama), sehingga angkanya memang sama persis — bukan replikasi
independen. Satu nuansa jujur: `no_nsga2` memiliki IGD sedikit lebih baik
(1.800 vs 1.905) meskipun HV lebih rendah dan variansinya lebih besar
(±122.94 vs ±29.81). Jadi weighted-sum tidak kalah pada semua metrik; hybrid
lebih baik pada hypervolume dan stabilitas, sedangkan IGD keduanya berdekatan.

![HV ablation](artifacts/figures/B_hypervolume.png)
![IGD ablation](artifacts/figures/B_igd.png)

---

## 8. Eksperimen C — sensitivitas (one-factor-at-a-time)

Sumber: `artifacts/experiments/C_sensitivity/factor_summary.json`.

Baris default (konfigurasi sama dengan baseline) adalah `crossover=0.8`,
`mut_type=0.05`, `mut_count=0.1`, `aco_alpha=1`, `aco_beta=2`, `aco_rho=0.2`.
Semua baris tersebut **identik menurut konstruksi** (HV 4193.00 ± 41.69,
IGD 5.661) — bukan replikasi independen.

| Faktor | Nilai | HV mean ± sd | IGD mean ± sd |
| --- | ---: | ---: | ---: |
| population | 30 | 3991.42 ± 187.88 | 4.623 ± 0.788 |
| population | 50 | 4117.28 ± 76.74 | 6.515 ± 0.017 |
| population | 100 | 4082.12 ± 54.75 | 8.642 ± 0.739 |
| crossover | 0.6 | 4191.55 ± 24.25 | 8.220 ± 0.140 |
| crossover | 0.8 | 4193.00 ± 41.69 | 5.661 ± 2.600 |
| crossover | 0.9 | 4089.08 ± 4.60 | 6.309 ± 3.049 |
| mut_type | 0.05 | 4193.00 ± 41.69 | 5.661 ± 2.600 |
| mut_type | 0.1 | 4157.65 ± 2.02 | 6.544 ± 1.908 |
| mut_type | 0.2 | 4109.18 ± 45.25 | 6.006 ± 1.849 |
| mut_count | 0.05 | 4163.19 ± 50.72 | 4.795 ± 0.137 |
| mut_count | 0.1 | 4193.00 ± 41.69 | 5.661 ± 2.600 |
| mut_count | 0.2 | 4086.92 ± 106.92 | 6.434 ± 0.201 |
| aco_alpha | 0.5 | 4090.58 ± 80.87 | 4.760 ± 0.536 |
| aco_alpha | 1 | 4193.00 ± 41.69 | 5.661 ± 2.600 |
| aco_alpha | 2 | 3966.68 ± 234.12 | 5.356 ± 0.352 |
| aco_beta | 1 | 4165.34 ± 9.48 | 5.968 ± 1.665 |
| aco_beta | 2 | 4193.00 ± 41.69 | 5.661 ± 2.600 |
| aco_beta | 3 | 4042.22 ± 55.01 | 5.431 ± 0.736 |
| aco_rho | 0.1 | 4155.97 ± 84.15 | **1.928 ± 1.090** |
| aco_rho | 0.2 | 4193.00 ± 41.69 | 5.661 ± 2.600 |
| aco_rho | 0.4 | 4139.50 ± 51.83 | 4.316 ± 0.124 |

Interpretasi yang dapat dipertanggungjawabkan: **tidak ada faktor yang secara
meyakinkan memperbaiki kedua metrik sekaligus**. `aco_rho=0.1` menurunkan IGD
tajam (1.93) dengan HV sedikit lebih rendah; `aco_alpha=2` dan `aco_beta=3`
menurunkan HV; `population` lebih besar menurunkan HV tetapi menaikkan IGD
(karena budget tetap → generasi lebih sedikit). Semua perbedaan ini berasal dari
2 seed saja, sehingga **tidak boleh** dijadikan rekomendasi parameter final.

![HV vs faktor](artifacts/figures/C_hypervolume.png)
![IGD vs faktor](artifacts/figures/C_igd.png)

---

## 9. Eksperimen D — karakteristik Pareto

Sumber: `artifacts/experiments/D_pareto_characteristics/pareto_summary.json`,
`pareto_solutions.csv`. Data berasal dari 5 arsip hybrid Eksperimen A.

- 5 run hybrid; 16 titik objek berbeda; **front nondominated = 2 titik**.
- HV gabungan (reference `(120, 5)`) = **4244.81**; spacing = `0.0`
  (degenerate karena front hanya 2 titik — bukan uniformity sempurna).
- HV gabungan ini tidak dapat dibandingkan langsung dengan HV per-run Eksperimen A
  karena basis agregasinya berbeda.

| Solusi | f1 | Exposure (E) | f2 = −E | HP akhir | Panjang path | Waypoint internal | B/F/T | Spawn/Kill/Leak | Durasi (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: |
| min_f1 | 0.00 | 26.181 | −26.181 | 20 | 18 | 7 | 22/26/25 | 73/35/38 | 110.0 |
| min_f2 | 1.00 | 30.409 | −30.409 | 21 | 26 | 10 | 26/20/30 | 76/43/33 | 126.4 |
| knee | 1.00 | 30.409 | −30.409 | 21 | 26 | 10 | 26/20/30 | 76/43/33 | 126.4 |

Catatan teknis: dengan hanya dua titik, aturan knee (jarak kuadrat ternormalisasi)
memberi skor seri `1.0` untuk kedua titik, sehingga `knee` kebetulan sama dengan
`min_f2`. Knee karena itu **tidak informatif** pada front dua titik.

Interpretasi permainan (dibedakan dari damage aktual):

- `min_f1` mencapai target HP tepat 20 (f1 = 0) dengan path pendek (18 sel) dan
  exposure geometris lebih rendah (26.18). Coverage yang lebih rendah → kill lebih
  sedikit (35) → leak lebih banyak (38) → HP turun tepat ke target.
- `min_f2` menukar deviasi HP +1 (HP 21) dengan exposure +4.23 (f2 membaik
  `−4.23`). Path lebih panjang dan berkelok (26 sel, 10 waypoint internal),
  coverage lebih tinggi → kill lebih banyak (43) → leak lebih sedikit (33).
- Pola ini menunjukkan **konflik nyata** antara `f1` (HP sedekat mungkin ke 20)
  dan `f2` (memaksimalkan exposure geometris, karena f2 = −exposure diminimisasi).
  Leak yang banyak pada kedua solusi **bukan kegagalan optimasi**: dengan base HP
  100 dan target 20, sekitar 80 damage memang diinginkan agar level berakhir dekat
  20 HP.
- Sesuai peringatan spesifikasi, exposure geometris (f2) **tidak sama** dengan
  damage aktual; damage aktual terlihat pada kill/leak/HP di tabel.

![Front Pareto hybrid](artifacts/figures/D_pareto_front.png)

---

## 10. Acceptance gate dan paritas HTML/Python

Sumber: `artifacts/verification/acceptance-report.md`,
`acceptance-report.json`, `parity-report.json`, `unittest.log`, `parity.log`,
`prototype-smoke.log`.

| Gate | Pemeriksaan | Bukti | Hasil |
| ---: | --- | --- | --- |
| 1 | Path S→G, ortogonal, feasible, dalam batas waypoint | `engine/tests/test_path.py` | PASS |
| 2 | Batch kosong dilewati; interval intra-batch 1 s | `engine/tests/test_simulator.py` | PASS |
| 3 | Batch berikutnya mulai setelah batch sebelumnya selesai spawn | `engine/tests/test_simulator.py` | PASS |
| 4 | Targeting, damage, splash, leak, HP konsisten | `engine/tests/test_simulator.py` | PASS |
| 5 | Dua objective dengan arah minimisasi benar | `engine/tests/test_objectives_algorithms.py` | PASS |
| 6 | NSGA-II dominance/crowding, arsip nondominated, pheromone dari arsip | test + `algorithms.py` | PASS |
| 7 | Seed + konfigurasi sama → deterministik | `engine/tests/test_objectives_algorithms.py` | PASS |
| 8 | Kasus acuan HTML dan Python selaras | `reference_cases.json` + `parity_check.mjs` | PASS (8/8) |

Angka pendukung: **66 test Python OK**, **8/8 kasus paritas** pada atol `1e-6`,
**12/12 smoke check** prototipe. Overall acceptance: **PASS**.

---

## 11. Keterbatasan, pekerjaan belum selesai, dan bias

### 11.1 Keterbatasan hasil

1. **Ruang path dibatasi monoton-timur**, sehingga rute dengan detour ke barat/
   utara tidak pernah dieksplorasi. Kesimpulan hanya berlaku untuk ruang ini.
2. **Reference front adalah front gabungan yang teramati** (in-sample), bukan
   front sebenarnya. Hybrid ikut menyumbang titik referensi, sehingga IGD/GD
   cenderung optimistis. Reference point `(120, 5)` juga asumsi sementara.
3. **Front sangat tipis** (2 titik gabungan; rata-rata ukuran front per-run hybrid
   = 3.2). Diversitas solusi rendah, dan spacing tidak bermakna pada front dua titik.
4. **Daya statistik rendah**: A/B 5 seed, C hanya 2 seed. Tidak ada uji
   inferensial/effect size (TBD). Klaim "menang 5/5 seed" bersifat deskriptif.
5. **Runtime satu mesin, satu kali per run**, dan tidak diuji; perbedaan runtime
   kecil tidak boleh ditafsirkan sebagai superioritas.
6. **Exposure adalah proksi geometris** berbobot DPS tanpa splash; ia sengaja
   tidak disamakan dengan damage aktual. Interpretasi gameplay dibatasi oleh ini.
7. **Konfigurasi tower (koordinat + statistik) dibekukan dari heuristik**, jadi
   seluruh hasil bersyarat pada layout/statistik tersebut.
8. **UI browser belum diuji klik end-to-end** di lingkungan ini; yang terbukti
   adalah kecocokan struktur DOM, paritas aturan inti, dan smoke test headless.

### 11.2 Bias desain yang perlu dicatat

- **Bias in-sample reference front** (poin 2 di atas) membuat metrik kualitas
  relatif, bukan absolut.
- **`no_aco` = baseline NSGA-II**: keduanya berbagi kode, sehingga bukan dua
  bukti independen.
- **Ablation `no_ga`** mengganti GA dengan batch acak tiap generasi, sehingga
  efeknya mencampur "tanpa evolusi batch" dengan "restart acak".
- **`no_nsga2`** memakai bobot/scaling weighted-sum (`0.5/0.5`, `80/30`) yang
  ditetapkan sebelum run tetapi tetap arbitrer.
- **Faktor `population` di C** berinteraksi dengan budget tetap: populasi lebih
  besar berarti generasi lebih sedikit, sehingga efek populasi dan jumlah
  generasi tercampur. Faktor "generasi" tidak divariasikan langsung.
- **Baris default C yang identik** mudah salah dibaca sebagai replikasi; laporan
  ini menandainya sebagai konfigurasi yang sama.

### 11.3 Pekerjaan yang belum selesai

- Menetapkan uji statistik, effect size, alpha, dan koreksi perbandingan.
- Menetapkan jumlah seed dan budget final, lalu menjalankan ulang A–D.
- Mengonfirmasi reference point/front dan normalisasi metrik.
- Menetapkan daftar metode pembanding dan pengganti ablation final.
- Memperluas ruang path (detour) dan meningkatkan keragaman front.
- Menyelesaikan kriteria penempatan tower dan statistik final.
- Uji browser end-to-end (klik path, impor/ekspor, animasi) secara manual/otomatis.

---

## 12. Reproduksi

Prasyarat: Python 3.14+ (stdlib inti; matplotlib opsional untuk figur) dan
Node.js 24+ untuk paritas/prototipe.

```powershell
# Semua langkah: config beku, config prototipe, data paritas,
# acceptance gate, lalu Eksperimen A-D.
python engine/scripts/run_all.py

# Analisis deskriptif dan indeks artefak
python engine/scripts/analyze_results.py
python engine/scripts/build_artifacts_index.py

# Hanya verifikasi
python -m unittest discover -s engine/tests -v
python engine/scripts/generate_parity_data.py
node engine/scripts/parity_check.mjs
node engine/scripts/prototype_smoke.mjs

# Bukti versi kode
python engine/scripts/record_provenance.py
```

Urutan penting: Eksperimen D membaca arsip hybrid dari Eksperimen A, jadi A harus
selesai lebih dulu. `run_all.py` sudah mengurutkannya.

---

## 13. Kesimpulan (hanya yang didukung hasil)

1. Pada lingkungan, konfigurasi beku, dan budget pilot ini, **hybrid
   ACO–GA–NSGA-II menghasilkan hypervolume dan IGD yang lebih baik daripada
   Random Search + Pareto, NSGA-II, dan SPEA2**, dan menang HV di seluruh 5 seed
   yang diuji (deskriptif, tanpa uji signifikansi).
2. **ACO adalah komponen dengan kontribusi terbesar** terhadap kualitas solusi
   pada ablation ini; GA dan NSGA-II berkontribusi lebih kecil, dengan
   weighted-sum menunjukkan IGD yang sebanding meski HV lebih rendah.
3. **Sensitivitas parameter belum dapat disimpulkan** dari 2 seed; hasil C hanya
   menunjukkan tren, bukan nilai optimal.
4. **Front Pareto yang ditemukan sempit** (2 solusi nondominated dari 16 titik
   gabungan), dengan trade-off terukur: menerima deviasi HP +1 meningkatkan
   exposure geometris +4.23 pada solusi `min_f2` dibanding `min_f1`.
5. **Implementasi memenuhi seluruh acceptance gate** dan paritas HTML/Python
   (66 test, 8/8 paritas, 12/12 smoke check), sehingga hasil eksperimen dapat
   direproduksi dari snapshot kode yang tercatat.

Semua angka di atas berasal dari artefak yang disimpan; tidak ada klaim di luar
hasil yang terukur. Nilai final untuk uji statistik, seed/budget, reference
front, dan kriteria tower tetap **TBD** dan harus dikunci sebelum studi formal.

---

## 14. Peta file

| Kebutuhan | Lokasi |
| --- | --- |
| Laporan ini | `results-report.md` |
| Indeks artefak | `artifacts-index.md` |
| Spesifikasi (tidak diubah) | `spec/research-design.md`, `spec/experiments.md`, `spec/system-spec.md` |
| Engine Python | `engine/td_levelgen/` |
| Konfigurasi beku + asumsi | `engine/configs/frozen_config.json`, `engine/configs/ASSUMPTIONS.md` |
| Skrip eksperimen | `engine/scripts/run_experiment_{a,b,c,d}.py`, `run_all.py`, `runner.py` |
| Analisis & indeks | `engine/scripts/analyze_results.py`, `build_artifacts_index.py` |
| Prototipe HTML | `prototype/index.html`, `app.js`, `sim-core.js`, `config.js` |
| Hasil per eksperimen | `artifacts/experiments/{A_algorithm_comparison,B_ablation,C_sensitivity,D_pareto_characteristics}/` |
| Verifikasi | `artifacts/verification/` |
| Figur | `artifacts/figures/` |
