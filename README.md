# TD Level Lab — Optimasi Multiobjektif Level Tower Defense (ACO × GA × NSGA-II)

Kerangka generasi level prosedural untuk game *Tower Defense* menggunakan pendekatan hibrida **Ant Colony Optimization (ACO)** untuk konstruksi lintasan waypoint ortogonal, **Genetic Algorithm (GA)** untuk komposisi gelombang musuh, dan **NSGA-II** untuk seleksi multiobjektif.

## Ringkasan Penelitian

- **Lingkungan**: Grid `15 × 15`, Spawn `(0, 7)`, Base `(14, 7)`, 9 tower tetap (`Basic ×3`, `Sniper ×3`, `Splash ×3`) yang dipilih dari *coverage heatmap*.
- **Representasi kandidat** $X = (P, C_W)$:
  - **Lintasan $P$**: `1–12` waypoint internal ortogonal tanpa pengulangan sel dan memenuhi cakupan minimal $\ge 2$ sel unik dalam jangkauan setiap tower.
  - **Komposisi wave $C_W$**: 5 wave $\times$ 3 slot batch `(tipe, jumlah)` untuk musuh `Basic` (100 HP, 1 dmg), `Fast` (60 HP, 1 dmg), dan `Tank` (200 HP, 3 dmg).
- **Fungsi objektif (minimisasi)**:
  - $f_1 = |\text{HP}_{\text{akhir}} - 20|$ (deviasi HP akhir base dari target 20)
  - $f_2 = -E(P)$ (negatif *exposure* geometris rata-rata per panjang Manhattan lintasan)
- **Hasil pilot (`pilot-v0.1`, seed `42`, budget `1.530` evaluasi)**:
  - Hybrid ACO–GA–NSGA-II mencatat **Hypervolume (HV) = `3365.06`** (lebih tinggi dibanding SPEA2 `3173.78`, NSGA-II `3141.30`, dan Random Search `3112.60` pada satu run deskriptif).

## Struktur Repositori

```text
├── index.html                 # Landing page utama (pilih Slide Presentasi atau Simulator)
├── vercel.json                # Konfigurasi static deployment Vercel
├── prototype/                 # Simulator & prototipe evolusioner interaktif (HTML/Canvas/JS)
├── engine/                    # Implementasi Python (td_levelgen), skrip eksperimen A–D, & tes
├── spec/                      # Spesifikasi sistem, rancangan penelitian, & protokol eksperimen
├── report/                    # Laporan penelitian, slide HTML, PPTX, & video simulasi
├── artifacts/                 # Output eksperimen (CSV/JSON), metrik, dan grafik hasil
├── artifacts-index.md         # Indeks artefak eksperimen
└── results-report.md          # Ringkasan hasil eksperimen A–D
```

## Menjalankan Secara Lokal

### 1. Landing Page, Slide Presentasi & Simulator Web

Jalankan static server dari root repositori:

```bash
python -m http.server 8000
```

Lalu buka di browser:
- **Landing page**: `http://localhost:8000/`
- **Slide presentasi**: `http://localhost:8000/report/slide-presentasi.html`
- **Simulator interaktif**: `http://localhost:8000/prototype/`

### 2. Engine & Eksperimen Python

```bash
# Menjalankan seluruh pipeline eksperimen (A–D) dan analisis
python engine/scripts/run_all.py

# Menjalankan unit test
python -m unittest discover -s engine/tests
```

## Dokumen & Presentasi

- Laporan lengkap: [`report/laporan-penelitian.md`](report/laporan-penelitian.md)
- Ringkasan hasil eksperimen: [`results-report.md`](results-report.md)
- Slide presentasi (web): [`report/slide-presentasi.html`](report/slide-presentasi.html)
- Slide presentasi (PowerPoint): [`report/slide-presentasi.pptx`](report/slide-presentasi.pptx)
