# Spesifikasi Sistem Tower Defense

> Kontrak prototype HTML, engine penelitian Python, simulator, dan optimizer. Desain penelitian di `research-design.md`; evaluasi di `experiments.md`.

## 1. Batas sistem

**HTML**: prototype interaktif untuk konfigurasi, visualisasi grid/path/tower/range, simulasi, dan statistik. **Python**: simulator dan optimizer penelitian dengan seed, konfigurasi beku, log, archive, metrik, dan ekspor. Prototype tidak harus menjalankan eksperimen A–D. Python adalah acuan evaluasi; kedua implementasi mengikuti aturan domain yang sama dan diverifikasi dengan kasus acuan.

## 2. Data domain

### Arena, tower, path

- Grid 15×15; S=(0,7), G=(14,7); sembilan region 5×5 opsional untuk mengorganisasi kandidat.
- Sembilan tower: Basic ×3, Sniper ×3, Splash ×3. Penempatan dipilih menggunakan coverage heatmap, lalu dibekukan; region tanpa tower sah.
- Strategi target baseline: First Enemy on Path.
- Path `[S,W1,...,WK,G]`; preset pilot `1 ≤ K ≤ 12`. ACO memilih kandidat sel langsung. Segmen wajib ortogonal/valid; tower cell tidak boleh dilalui; sel path tidak boleh diulang. **Constraint dikonfirmasi:** path harus melewati sedikitnya dua sel unik dalam range setiap tower. Satu sel dapat memenuhi kuota beberapa tower sekaligus. Saat membangun path, catat counter cakupan per tower hingga nilai 2; Base hanya boleh diterima jika seluruh counter mencapai 2, dan transisi yang membuat sisa kuota tak mungkin dipenuhi dipangkas. Path buntu atau yang kuota cakupannya tidak dapat dipenuhi ditolak/dikonstruksi ulang; layout tower tidak boleh dibekukan jika validator tidak menemukan path feasible.
- Komposisi tower 3 Basic, 3 Sniper, 3 Splash. Range yang dikonfirmasi: Basic 2, Sniper 5, Splash 1 sel. Nilai awal pilot untuk atribut lain: Basic (damage 10, 1 shot/s), Sniper (damage 30, 0,5 shot/s), Splash (damage 8, 0,8 shot/s, radius 1); jarak Euclidean pusat sel dan proyektil instan. Statistik dan koordinat layout disimpan sebagai konfigurasi, bukan konstanta kode.

### Wave dan enemy genome

- Lima wave, tiga slot batch per wave.
- Batch `(type,count)`; `count=0` menyatakan batch kosong, tipe diabaikan. Kromosom: 15 pasangan = 30 nilai primitif.
- Tipe B/F/T. Nilai pilot: Basic (HP100,speed1.0,damage1), Fast (HP60,speed1.8,damage1), Tank (HP200,speed0.6,damage3). HP Tank 200 dikonfirmasi; atribut musuh lainnya provisional.
- Preset pilot: count 0–10 per batch, total 1–20 per wave, 25–100 per level; constraint diterapkan bersama-sama. Batch kosong tetap sah.

## 3. Waktu spawn dan gerak

**Dikonfirmasi:** interval antar-musuh dalam batch 1 detik. Batch selanjutnya mulai di-spawn setelah seluruh musuh batch sebelumnya telah di-spawn; tidak menunggu musuh tersebut mati atau mencapai Base. Batch kosong langsung dilewati.

Musuh pertama di-spawn pada waktu mulai batch, berikutnya setiap 1 detik; batch berikutnya mulai 1 detik setelah spawn musuh terakhir batch sebelumnya. Interval dan jeda antarbatches 1 detik dikonfirmasi. Wave baru mulai 5 detik setelah semua musuh wave sebelumnya selesai di-spawn, tanpa menunggu wave dibersihkan (pilot). Fixed timestep 0,1 detik, posisi sub-sel kontinu, urutan event per tick: spawn → targeting/serangan → resolusi damage → gerak → resolusi leak. Simulasi berhenti saat semua wave selesai dan semua musuh mati/bocor, HP Base mencapai 0, atau 600 detik; timeout mencatat musuh unresolved.

Musuh bergerak kontinu sepanjang polyline dengan kecepatan tipe; posisi dihitung pada fixed timestep 0,1 detik. HP Base awal 100; target objective baseline 20. Musuh yang mencapai Base mengurangi HP sesuai atribut yang dikonfigurasi. Nilai waktu ini preset pilot.

## 4. Evaluasi objective

Keluaran minimisasi:

- `f1 = abs(base_hp_final - 20)` (target 20 adalah baseline; bekukan sebelum studi).
- `f2 = -E(path)`, exposure geometris yang dinormalisasi terhadap panjang path.

Preset exposure: `s` adalah pusat setiap sel path unik setelah Spawn; `L` panjang Manhattan dalam sel dan sama dengan jumlah sel tersebut untuk path tanpa sel berulang. Gunakan jarak Euclidean ke pusat tower, batas range inklusif, `DPS=damage×fire_rate`; Splash memakai DPS dasar tanpa asumsi jumlah musuh. `E=(1/L) Σ_s Σ_q I[d(s,T_q)≤R_q]DPS_q`. Coverage tumpang tindih menjumlahkan DPS tower. Nilai provisional; Python dan HTML wajib memakai fungsi/tes acuan yang sama. Simpan exposure mentah dan objective. Diagnostic (bukan objective tambahan): HP akhir, spawned/killed/leaked, unresolved, waktu, damage tower, feasibility.

## 5. Algoritma

### ACO path

Bangun node kandidat waypoint dan edge untuk koneksi segmen ortogonal valid yang menghindari sel tower/constraint. Semut mulai di Spawn, memilih kandidat feasible berdasar pheromone dan heuristic sambil memperbarui counter sel dalam range untuk sembilan tower. Satu sel yang berada dalam beberapa range menaikkan counter tiap tower tersebut satu kali. Base hanya menjadi kandidat terminal setelah setiap counter mencapai dua; segmen yang mengulang sel tidak boleh dihitung kembali.

Preset pilot: `α=1`, `β=2`, `η(i,j)=1/(1+d_M(j,G))`, `τ0=1`, `ρ=0,2`, `Q=1`; maksimal 100 transisi konstruksi, dead end ditolak. Heuristic ini memberi bias menuju Base; exposure tetap ditangani objective dan pheromone.

Pheromone memakai evaporasi dan deposit dari lintasan feasible nondominated Pareto archive (**dikonfirmasi**). Preset pilot memakai semua path archive (maksimum 100); tiap path menambah `Q/|A|` ke edge yang dilaluinya; pheromone dibatasi `[10^-6,10]`. Nilai dan batas ini provisional.

### GA dan NSGA-II

- GA mengubah komposisi batch. Crossover uniform level batch menjaga pasangan `(type,count)` utuh; mutasi tipe memilih tipe lain, mutasi count mengubah integer.
- Preset pilot GA: crossover uniform blok batch `p_c=0,8`, mutasi tipe `p_t=0,1`, mutasi count `p_n=0,1`; perubahan count delta seragam dari `{-3,-2,-1,+1,+2,+3}`. Probabilitas berlaku per batch.
- Repair harus mematuhi constraint yang dibekukan dan deterministic atau memakai RNG tercatat.
- Solusi gabungan `X=(path, seluruh wave)`. NSGA-II: nondominated sorting, crowding distance, tournament, elitist survival pada dua objective minimisasi.
- Preset pilot: populasi 30, 30 offspring per generasi, satu path per semut, komposisi feasible dipasangkan satu-ke-satu setelah seeded shuffle, 50 generasi (maksimum 1.530 evaluasi), tiga seed pilot `0,1,2`, archive maksimum 100. ACO mengonstruksi ulang path setiap generasi; NSGA-II menyeleksi survivor parent+offspring. Semua nilai ini provisional.
- Infeasible handling harus sama antar metode dan dinyatakan eksplisit.

## 6. Antarmuka prototype HTML

Antarmuka mengikuti urutan kerja penelitian: tetapkan tata letak tower, atur skenario dan parameter generasi, tinjau proses generasi, lalu simulasi kandidat dan evaluasi eksperimen.

| Halaman/tab                  | Isi dan tindakan utama                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tower & Heatmap**          | Grid 15×15; generate/suggest layout 3 Basic, 3 Sniper, 3 Splash; pindahkan tower manual; tampilkan range; bangun heatmap coverage-count dan weighted-DPS; bekukan/simpan layout untuk satu campaign. Layout suggestion adalah rekomendasi yang dapat diedit, bukan keputusan otomatis final. Kandidat tidak boleh menempati Spawn/Base atau sel yang telah dipakai tower lain. Layout hanya dapat dibekukan setelah validator menemukan path feasible yang melewati minimal dua sel dalam range setiap tower. |
| **Generation & Game Config** | Atur path/grid constraints, atribut tower/musuh, lima wave × tiga batch, batas jumlah, spawn/wave timing, objective, seed, serta parameter ACO/GA/NSGA-II. Tampilkan proses generasi secara bertahap: path semut, komposisi offspring, validasi/repair, nilai objective, rank/crowding, archive Pareto, dan kurva evaluasi. Parameter diberi label `confirmed`, `pilot`, atau `custom`; konfigurasi dapat divalidasi sebelum run.                                                                             |
| **Simulation**               | Pilih kandidat atau masukkan path dan komposisi tertentu; jalankan, pause, step, dan reset simulasi; visualisasikan spawn, gerak, target tower, serangan/damage, leak, HP Base, waktu, serta diagnostic/objective. Simulasi kandidat terpilih memakai snapshot konfigurasi yang sama dengan run asal.                                                                                                                                                                                                         |
| **Experiments & Results**    | Buat campaign berisi metode/varian dan seed; jalankan/lanjutkan run; pantau budget, status, runtime, feasibility, objective, dan metrik. Bandingkan Pareto front/arsip, tampilkan hasil ablation/sensitivitas, serta ekspor ringkasan dan laporan Markdown. HTML dapat mengorkestrasi run pilot; engine Python tetap acuan eksperimen terkontrol.                                                                                                                                                             |

Heatmap untuk layout menghitung, pada setiap sel peta, jumlah tower yang menjangkaunya dan total DPS tersedia dari tower layout saat ini. Untuk menyarankan layout, preset awal memakai greedy marginal coverage dengan skor `Σ_cell min(1, DPS_coverage(cell)/15)`, dengan 15 sebagai DPS tertinggi per tower pada preset pilot: iterasi tipe Basic, Sniper, Splash dan slot dalam urutan tetap, pilih sel kosong yang memberi kenaikan skor terbesar, lalu tie-break koordinat `(y,x)` menaik. Semua saran dapat dipindah dan diubah sebelum layout dibekukan. Formula score dan urutan tipe disimpan bersama layout. Setelah saran/edit, validator path harus membuktikan feasibility terhadap constraint dua sel per tower; greedy coverage score sendiri tidak menjamin feasibility. Heatmap global tidak berubah mengikuti path; exposure per kandidat berubah saat path berubah.

Sediakan **Save**, **Save As/Version**, **Load**, dan **Export/Import Project**. Snapshot konfigurasi yang dipakai run menjadi immutable; perubahan sesudahnya membuat versi konfigurasi baru. Simpan draft di browser IndexedDB dan sediakan ekspor paket proyek agar data tidak hanya bergantung pada penyimpanan browser.

## 7. Engine Python dan kontrak data

Komponen logis: config/schema, tower layout/heatmap, path validator, spawn/combat simulator, objective evaluator, ACO, GA operators, NSGA-II/archive, campaign runner, metrik dan report/export. Gunakan JSON untuk config/manifests/archive, JSONL untuk event/evaluation log, CSV untuk tabel metrik, dan Markdown untuk laporan; format ini menjadi preset penyimpanan awal.

Contoh skema konseptual (angka contoh bukan konfigurasi disahkan):

```json
{
  "environment": { "grid": { "width": 15, "height": 15 }, "spawn": [0, 7], "base": [14, 7], "tower_layout": { "version": "layout-v1", "frozen": true, "towers": "nine configured tower records" } },
  "path": { "waypoints": [[0, 7], "...", [14, 7]] },
  "waves": [
    {
      "batches": [
        { "type": "B", "count": 5 },
        { "type": "F", "count": 0 },
        { "type": "T", "count": 2 }
      ]
    }
  ],
  "game_config": { "tower_stats": {}, "enemy_stats": {}, "spawn_interval_seconds": 1, "tick_seconds": 0.1, "base_hp": 100 },
  "constraints": { "waypoints_min": 1, "waypoints_max": 12, "batch_count_max": 10, "wave_total_min": 1, "wave_total_max": 20, "level_total_min": 25, "level_total_max": 100 },
  "seed": 0,
  "config_version": "pilot-v0.1",
  "parameters": { "population": 30, "generations": 50, "ants_per_generation": 30 },
  "objectives": { "base_hp_deviation": 0, "negative_exposure": 0 }
}
```

Schema memvalidasi koordinat, layout, wave/slot, tipe/count, bounds, seed, parameter, dan versi config. Struktur proyek: `project.json`, `configs/<version>.json`, `runs/<run-id>/manifest.json`, `evaluations.jsonl`, `archive.json`, `metrics.csv`, `report.md`, dan visualisasi. Tiap run menyimpan config/version immutable, seed, metode/varian, log kandidat/objective, repair/feasibility, evaluasi, runtime, diagnostic, archive, metrik, dan status selesai/timeout/error. Paket ekspor dapat diimpor ulang tanpa kehilangan konfigurasi maupun hasil.

Nilai placeholder jumlah tower pada contoh JSON hanya untuk menjelaskan skema; konfigurasi nyata menyimpan sembilan record tower berisi ID, tipe, koordinat, dan statistik efektif atau referensi statistik per tipe.

## 8. Pseudocode sistem tingkat tinggi

```text
load frozen environment/config; initialize seeded RNG, pheromone and empty archive
construct initial paths with ACO; create feasible enemy-composition genomes
validate/repair or reject; simulate each finalized joint candidate and calculate both objectives
update nondominated archive
while evaluation budget remains:
    select GA parents by NSGA-II binary tournament; crossover/mutate enemy batches
    construct new feasible paths with ACO; pair paths and enemy genomes
    validate/repair or reject; simulate finalized candidates and calculate both objectives
    update NSGA-II ranks/crowding and select survivors from parents + offspring
    update Pareto archive
    evaporate pheromone and deposit using nondominated archive paths
    log seed, config, evaluations, objectives, feasibility and runtime
export archive, logs, metrics and reproducibility metadata
```

Pseudocode ini mengikuti preset pilot v0.1; nilai pilot dapat diubah melalui konfigurasi dan direkam pada manifest run.

## 9. Acceptance

Path feasible, tersambung, bounded, dan melewati ≥2 sel unik dalam range masing-masing tower; satu sel boleh memenuhi kuota beberapa tower; batch kosong tidak spawn; interval dan jeda batch benar; combat mengikuti config dan First Enemy on Path; objective identik arah/rumus; NSGA-II/archive nondominated benar; pheromone menggunakan path nondominated archive; seed/config sama deterministik dalam mode penelitian; kasus HTML/Python selaras; ekspor dapat dimuat ulang tanpa kehilangan config.
