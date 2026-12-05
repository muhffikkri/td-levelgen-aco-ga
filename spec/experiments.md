# Skenario Eksperimen dan Pengujian Tower Defense

> Dokumen protokol evaluasi. Landasan metode ada di `research-design.md`; kontrak teknis ada di `system-spec.md`.

Empat kelompok eksperimen A–D dipertahankan sesuai keputusan pengguna. Semua metode memakai lingkungan, aturan constraint, simulator, seed set, dan budget evaluasi yang sebanding. Angka yang belum disahkan ditandai rekomendasi pilot.

## Prasyarat studi utama

Bekukan koordinat dan statistik tower, atribut musuh, aturan combat/spawn/wave, batas path dan batch, objective, konfigurasi algoritma, seed, serta anggaran. Tetapkan reference point/front dan normalisasi metrik Pareto sebelum melihat hasil. Catat versi kode dan konfigurasi tiap run.

## Eksperimen A — Perbandingan algoritma utama

**Tujuan:** menilai hybrid ACO–GA–NSGA-II terhadap metode pembanding.

| Metode                        | Path                           | Batch musuh     | Seleksi          |
| ----------------------------- | ------------------------------ | --------------- | ---------------- |
| Random Search + Pareto filter | Random feasible                | Random feasible | Pareto filtering |
| NSGA-II                       | Representasi/operator feasible | GA              | NSGA-II          |
| SPEA2                         | Representasi/operator feasible | GA              | SPEA2            |
| Hybrid utama                  | ACO                            | GA              | NSGA-II          |

Daftar ini rekomendasi pembanding; konfirmasi metode final sebelum protokol. Samakan jumlah evaluasi simulator (serta seed dan domain feasible); dokumentasikan operator yang diperlukan baseline.

Laporkan HV, IGD, GD, spread/spacing, feasibility rate, jumlah evaluasi, runtime, dan variasi antar-run. Jenis uji statistik, effect size, alpha, dan koreksi multiple comparisons TBD dan harus dipilih sebelum hasil final.

## Eksperimen B — Ablation study

| Varian        | Komponen dihilangkan | Pengganti operasional (rekomendasi, perlu dikunci) |
| ------------- | -------------------- | -------------------------------------------------- |
| Hybrid penuh  | —                    | ACO + GA + NSGA-II                                 |
| Tanpa ACO     | ACO                  | Waypoint GA atau random feasible                   |
| Tanpa GA      | GA                   | Mutasi/pencarian batch alternatif                  |
| Tanpa NSGA-II | NSGA-II              | Weighted-sum/scalarized selection                  |

Tetapkan satu pengganti per varian, seed, dan budget yang sama. Untuk scalarisasi, bobot harus ditetapkan sebelumnya. Laporkan metrik A, perubahan terhadap hybrid, feasibility, dan contoh solusi.

## Eksperimen C — Sensitivitas parameter

Grid berikut pernah diajukan dan hanya rekomendasi pilot:

| Parameter                             | Kandidat pilot    | Status                                                               |
| ------------------------------------- | ----------------- | -------------------------------------------------------------------- |
| Ukuran populasi                       | 30, 50, 100       | 30 pernah dicatat sebagai populasi awal; seluruh rentang provisional |
| Generasi                              | 50, 100, 150, 200 | Provisional                                                          |
| Crossover batch                       | 0,6; 0,8; 0,9     | Provisional                                                          |
| Mutasi tipe                           | 0,05; 0,1; 0,2    | Provisional                                                          |
| Mutasi jumlah                         | 0,05; 0,1; 0,2    | Provisional                                                          |
| ACO α                                 | 0,5; 1,0; 2,0     | Provisional                                                          |
| ACO β                                 | 1,0; 2,0; 3,0     | Provisional                                                          |
| Evaporasi ρ                           | 0,1; 0,2; 0,4     | Provisional                                                          |
| Batas waypoint/count dan batch kosong | TBD               | Belum ada grid disahkan                                              |

Gunakan pilot untuk mengurangi biaya desain besar; ubah satu faktor atau gunakan desain terencana yang menyatakan interaksi. Spawn interval 1 detik adalah aturan yang disetujui, bukan faktor sensitivitas kecuali keputusan itu dibuka kembali. Laporkan kualitas, feasibility, runtime/evaluasi, dan variasi antar-seed.

## Eksperimen D — Karakteristik Pareto

Nilai kualitas dengan HV, IGD, GD, spread/spacing, runtime/evaluasi, dan feasibility. Tetapkan reference set/point dan normalisasi sebelum run. Kedua objective adalah minimisasi (`f1` deviasi HP target, `f2` negatif exposure).

Interpretasi solusi: plot f1–f2; tunjukkan ekstrem dan kompromi; ringkas coverage/exposure path, komposisi Basic/Fast/Tank/campuran, HP akhir, musuh mati/bocor, waktu, dan statistik combat. Simpan archive mentah. Bedakan exposure geometris dari damage aktual.

## Acceptance gate implementasi

1. Path tersambung S→G, ortogonal, feasible, dan berada pada batas waypoint.
2. Batch kosong dilewati; batch aktif memakai interval 1 detik antar-musuh.
3. Batch berikutnya mulai setelah batch terdahulu selesai di-spawn, meski musuh sebelumnya masih hidup.
4. Tower menargetkan sesuai aturan; damage, Splash, bocor, dan HP konsisten.
5. Evaluator menghitung dua objective dengan arah yang benar.
6. NSGA-II dominance/crowding dan archive nondominated benar; pheromone menerima path archive nondominated.
7. Seed+konfigurasi sama deterministik dalam mode penelitian.
8. Kasus acuan HTML dan Python selaras.

Ini gate verifikasi implementasi, bukan hasil eksperimen.

## Artefak per run dan TBD

Simpan eksperimen/varian, config, seed, versi kode, budget, runtime, log evaluasi/generasi, repair/feasibility, objectives, diagnostic, archive, dan metrik. TBD: jumlah seed, budget, batas runtime, uji/effect size, reference front/point, metode pembanding final, pengganti ablation, grid sensitivitas final, kriteria pemilihan tower, dan kriteria hasil memadai. Simpan juga figure dan grafik yang digunakan pada setiap eksperimen
