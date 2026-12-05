# Spesifikasi Sistem Tower Defense

> Kontrak prototype HTML, engine penelitian Python, simulator, dan optimizer. Desain penelitian di `research-design.md`; evaluasi di `experiments.md`.

## 1. Batas sistem

**HTML**: prototype interaktif untuk konfigurasi, visualisasi grid/path/tower/range, simulasi, dan statistik. **Python**: simulator dan optimizer penelitian dengan seed, konfigurasi beku, log, archive, metrik, dan ekspor. Prototype tidak harus menjalankan eksperimen A–D. Python adalah acuan evaluasi; kedua implementasi mengikuti aturan domain yang sama dan diverifikasi dengan kasus acuan.

## 2. Data domain

### Arena, tower, path

- Grid 15×15; S=(0,7), G=(14,7); sembilan region 5×5 opsional untuk mengorganisasi kandidat.
- Delapan tower: Basic ×2, Sniper ×3, Splash ×3. Penempatan dipilih menggunakan coverage heatmap, lalu dibekukan; region tanpa tower sah.
- Strategi target baseline: First Enemy on Path.
- Path `[S,W1,...,WK,G]`; `K_min ≤ K ≤ K_max` dan nilai batas TBD. ACO memilih kandidat sel langsung. Segmen wajib ortogonal/valid; tower cell tidak boleh dilalui. Kebijakan sel berulang, persilangan, overlap, simplifikasi, buntu, repair/reject TBD.
- Koordinat tower serta range, damage, fire rate, projectile, Splash, tie-break, dan urutan update TBD; jangan hard-code sebagai keputusan tanpa konfigurasi.

### Wave dan enemy genome

- Lima wave, tiga slot batch per wave.
- Batch `(type,count)`; `count=0` menyatakan batch kosong, tipe diabaikan. Kromosom: 15 pasangan = 30 nilai primitif.
- Tipe B/F/T. Baseline provisional: Basic (HP100,speed1.0,damage1), Fast (60,1.8,1), Tank (350,0.6,3).
- Batas jumlah per batch/wave/total TBD. Rentang 1–10 aktif, 5–20 per wave, 25–100 total pernah diusulkan sebagai pilot saja.

## 3. Waktu spawn dan gerak

**Dikonfirmasi:** interval antar-musuh dalam batch 1 detik. Batch selanjutnya mulai di-spawn setelah seluruh musuh batch sebelumnya telah di-spawn; tidak menunggu musuh tersebut mati atau mencapai Base. Batch kosong langsung dilewati.

TBD: timestamp batch berikutnya relatif ke spawn terakhir, tick/event ordering, transisi wave dan kondisi “wave selesai”, kondisi akhir simulasi, timeout, serta perilaku musuh ketika simulasi berhenti. Jangan menyamakan transisi batch dengan transisi wave.

Musuh bergerak sepanjang polyline dengan kecepatan tipe. Panjang segmen ortogonal dapat dihitung dengan Manhattan. Interpolasi/tick dan posisi sub-sel perlu ditetapkan. HP Base awal 100; target objective baseline 20. Musuh yang mencapai Base mengurangi HP sesuai atribut yang dikonfigurasi.

## 4. Evaluasi objective

Keluaran minimisasi:

- `f1 = abs(base_hp_final - 20)` (target 20 adalah baseline; bekukan sebelum studi).
- `f2 = -E(path)`, exposure geometris yang dinormalisasi terhadap panjang path.

Formula E, metrik jarak, discretization, aturan range, perlakuan Splash, dan normalisasi TBD. Tentukan satu rumus yang sama di Python/HTML. Simpan exposure mentah serta nilai objective. Diagnostic (bukan objective tambahan): HP akhir, spawned/killed/leaked, waktu, damage tower, feasibility.

## 5. Algoritma

### ACO path

Bangun node kandidat waypoint dan edge untuk koneksi segmen ortogonal valid yang menghindari sel tower/constraint. Semut mulai di Spawn, memilih kandidat feasible berdasar pheromone dan heuristic, lalu mencapai Base dengan jumlah waypoint sah.

`p(i→j) ∝ τ(i,j)^α × η(i,j)^β` pada kandidat feasible. α, β, η, inisialisasi τ, evaporasi ρ, Q, terminasi, dan kebijakan dead end TBD. Heuristic berbasis coverage masih opsi pilot.

Pheromone memakai evaporasi dan deposit dari lintasan nondominated Pareto archive (**dikonfirmasi**). Normalisasi kontribusi multiobjektif dan pemilihan/subset archive TBD.

### GA dan NSGA-II

- GA mengubah komposisi batch. Crossover uniform level batch menjaga pasangan `(type,count)` utuh; mutasi tipe memilih tipe lain, mutasi count mengubah integer.
- Nilai pilot yang pernah diajukan: crossover 0,8; mutasi tipe 0,05; mutasi count 0,1. Bukan nilai final.
- Repair harus mematuhi constraint yang dibekukan dan deterministic atau memakai RNG tercatat.
- Solusi gabungan `X=(path, seluruh wave)`. NSGA-II: nondominated sorting, crowding distance, tournament, elitist survival pada dua objective minimisasi.
- ACO menyediakan variasi path, GA variasi batch, NSGA-II seleksi solusi gabungan. Frekuensi ACO, pairing, sinkronisasi, ukuran archive, stop budget, dan urutan update TBD.
- Infeasible handling harus sama antar metode dan dinyatakan eksplisit.

## 6. Antarmuka prototype HTML

Minimum: grid 15×15 dan region opsional; edit/lihat Spawn, Base, tower/range; edit dan validasi path; edit lima wave × tiga batch termasuk slot kosong; kendali parameter bertanda provisional/fixed; jalankan simulasi dan tampilkan spawn, gerak, target, damage, bocor, HP Base; tampilkan objective/diagnostic; impor-ekspor konfigurasi JSON.

Prototype alat demonstrasi, bukan orchestrator studi. Simpan konfigurasi eksperimen beku terpisah dari kendali eksplorasi UI.

## 7. Engine Python dan kontrak data

Komponen logis: config/schema, path validator, spawn/combat simulator, objective evaluator, ACO, GA operators, NSGA-II/archive, runner, metrik dan export. Format final JSON/CSV/Parquet TBD.

Contoh skema konseptual (angka contoh bukan konfigurasi disahkan):

```json
{
  "environment": { "grid": { "width": 15, "height": 15 }, "spawn": [0, 7], "base": [14, 7], "tower_layout": "frozen-reference" },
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
  "seed": 0,
  "parameters": {},
  "objectives": { "base_hp_deviation": 0, "negative_exposure": 0 }
}
```

Schema final memvalidasi koordinat, wave/slot, tipe/count, bounds, seed, dan versi config. Tiap run menyimpan config/version, seed, metode, log kandidat/objective, repair/feasibility, evaluasi, runtime, diagnostic, archive, serta metrik.

## 8. Pseudocode sistem tingkat tinggi

```text
load frozen environment/config; initialize seeded RNG, population, pheromone, archive
evaluate initial joint solutions with the same simulator and objectives
update nondominated archive
while evaluation budget remains:
    construct feasible paths with ACO
    create batch genomes with GA block crossover/mutation
    assemble and evaluate joint candidates
    update NSGA-II ranks, crowding and elitist population
    update Pareto archive
    evaporate pheromone and deposit using nondominated archive paths
    log seed, config, evaluations, objectives, feasibility and runtime
export archive, logs, metrics and reproducibility metadata
```

Pseudocode ini konseptual; kuota kandidat/generasi, pairing tepat, truncation archive, dan stopping budget harus ditentukan sebelum implementasi final.

## 9. Acceptance

Path feasible, tersambung dan bounded; batch kosong tidak spawn; interval dan aturan batch benar; combat mengikuti config dan First Enemy on Path; objective identik arah/rumus; NSGA-II/archive nondominated benar; pheromone menggunakan path nondominated archive; seed/config sama deterministik dalam mode penelitian; kasus HTML/Python selaras; ekspor dapat dimuat ulang tanpa kehilangan config.
