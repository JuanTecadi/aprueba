# aPrueba 5to

Tablet-first practice game for 5to grado students in Venezuela. This repository holds the web prototype, served with GitHub Pages.

## Files

| File | What it holds | Source of truth |
|---|---|---|
| `index.html` | Layout, styles and logic. No student text in the code. | This repository |
| `textos.json` | Every text the student reads (Spanish, Venezuelan usage) | Project document *Aprueba – Textos* |
| `ajustes.json` | Settings | Project document *Aprueba – Ajustes* |
| `questions-4to.json`, `questions-5to.json`, `questions-6to.json` | Approved questions, Temas and Subtemas, one file per grade | Master workbooks `Aprueba_4to_T01-T12.xlsx`, `Aprueba_5to_Phase1_T01-T12.xlsx`, `Aprueba_6to_T01-T12.xlsx` |
| `img/` | Logo version 2 (badge monogram; grade logos on light and dark, app icon) and the mascot version 3, the chivo in a vinotinto shirt (three poses; since 11 November 2026) | Project folders `claude/images/logo/v2/` and `claude/images/mascot/v3/` |
| `img/app/`, `manifest.webmanifest` | App icon for the home screen (iPad/iPhone, Android) and install on Windows/Mac (10 November 2026): PNG icons built from `img/aprueba-icon.svg` by `tools/make_appicons.py`; opens full screen | This repository |
| `videos/` | The four videos of *Ayuda* (23 November 2026): `ayuda.mp4` (the help video, also on the login), `estudiantes.mp4`, `familias.mp4`, `docentes.mp4`, each with its still image `.jpg`; downloaded only when tapped | Built in the project, `claude/promo/` |
| `supabase/schema.sql` | Database: tables, access rules, save function (with the bonuses), leaderboard function `tabla_posiciones`, backstage views | This repository (matches the live Supabase database) |
| `tools/build_textos.py` | *Aprueba – Textos* → `textos.json`, with checks | This repository |
| `tools/build_ajustes.py` | *Aprueba – Ajustes* → `ajustes.json`, with checks (moved here 4 November 2026) | This repository |
| `tools/export_questions.py` | Master workbook → one grade's question file (`questions-<grade>.json`), with option codes K, D1, D2, D3 | This repository |
| `tools/make_appicons.py` | `img/aprueba-icon.svg` → the app icons in `img/app/` (needs `rsvg-convert`) | This repository |
| `docs/code-notes.md` | How `index.html` and the tests are built now (structure, tokens, views, helpers, the database in short); read before changing the app (11 November 2026) | This repository |
| `tests/` | Local browser tests (Playwright) with a stand-in for Supabase (`mock-supabase.js`) and a helper that measures touch areas and contrast (`sweep.js`) | This repository |

The JSON files are generated from the project documents; do not edit them by hand.

## Data

No student data is stored in this repository. Accounts are in Supabase since v0.2 step 3; Pruebas, answers (with the option code K, D1, D2 or D3) and thumbs since step 4. Only the sound on/off choice, and a Prueba that could not be sent yet, stay on the device.

## Tests

From the repository folder: `python3 -m http.server 8765 &` then run each file with `node tests/<file>`: `test-accounts.js` (67 checks), `test-save.js` (19), `test-temas12.js` (45), `test-step2.js` (72), `test-step3.js` (197), `test-step4.js` (192), `test-step5.js` (34) and `test-rachas.js` (69); 695 checks in all, at 1180 × 820, 820 × 1180 and 390 × 844. Most take a folder for screenshots as an optional argument.

## History

- v0.1 (October 2026): built and published on claude.ai, published version 23. Moved here unchanged on 30 October 2026.
- v0.2 step 3 (30 October 2026): accounts: sign-up by the parent, login, nickname at the first login, Configuración.
- v0.2 step 4 (30 October 2026): Pruebas, answers and thumbs saved in Supabase; option codes in questions.json.
- Content export (2 November 2026): Ciencias Temas 1 to 12 (722 questions).
- Content export (2 November 2026): Lengua Temas 6 to 12 added; 928 questions (Ciencias 328, Lengua 326, Matemáticas 159, Sociales 115).
- Content export (3 November 2026): Sociales Temas 6 to 11 added (all 11 Sociales Temas); 1.095 questions (Ciencias 328, Lengua 326, Matemáticas 159, Sociales 282). Source: Aprueba_5to_Phase1_T01-T05_plus_CIE_LEN_SOC_T06-T12.xlsx.
- Content export (3 November 2026): Matemáticas Temas 6 to 12 added (all four materias complete); 1.343 questions (Ciencias 328, Lengua 326, Matemáticas 407, Sociales 282). Source: Aprueba_5to_Phase1_T01-T12.xlsx. `tests/test-temas12.js`: 45 checks, including a Prueba in every new Matemáticas Tema and Todo Matemáticas.
- Content export (1 December 2026): 5to Ciencias completed to 15 questions per Subtema (212 New); 1.555 questions (Ciencias 540, Lengua 326, Matemáticas 407, Sociales 282); 29 existing Ciencias questions got a cluster (text unchanged). Source: Aprueba_5to_Phase1_T01-T12.xlsx (OneDrive › 01 Aprueba › 01 Contenidos).
- Content export (2 December 2026): 5to Lengua, Matemáticas and Sociales completed (560 New: Lengua 214, Matemáticas 133, Sociales 213); 2.115 questions (Ciencias 540, Lengua 540, Matemáticas 540, Sociales 495); 1 existing Sociales question got a cluster (text unchanged). Source: Aprueba_5to_Phase1_T01-T12.xlsx (OneDrive › 01 Aprueba › 01 Contenidos).
- «Otra prueba» and Progreso (3 December 2026, branches `otra-prueba` and `mapa-resumen`): «Otra prueba» goes back to the chooser (a Tema or Todo [Materia] Prueba → that Materia's screen; Todo [grado] → the main page). Progreso opens on a summary (the grade % on a yellow tile, the four Materias with their %, a bar and «N de 12 temas iniciados»; tapping a Materia opens its map); the Todo map of 48 rows and the map tabs removed; each Materia map gets «‹ Volver», small tiles across the top (Todo [grado] and the four Materias) and the colour key. 2 new texts (`mapaTemasIniciados`, `mapaResumenNota`).
- Content export (10 December 2026): first thumbs review (file Aprueba_Pulgares_2026-12-04.xlsx, approved by the author): 61 questions changed in text only, same IDs, Subtemas and clusters (4to 20, 5to 21, 6to 20); counts unchanged (4to 2.160, 5to 2.115, 6to 2.176). Their thumbs were moved to `ratings_archivo`. Source: the three masters (OneDrive › 01 Aprueba › 01 Contenidos).
- 4to and 6to, step 4 (18 November 2026, branch `grados`): one question file per grade; `questions.json` renamed `questions-5to.json` (same content); `questions-4to.json` 2,160 questions (540 per Materia; 4 Verify items included) and `questions-6to.json` 2,176 (Ciencias 544, Lengua 540, Matemáticas 552, Sociales 540). The exporter now also orders Fixed options written as months, ordinals, centuries in Roman numerals, «Unos …», «Hace unos …» and with the minus sign «−» (the 5to export is unchanged byte for byte).
- 4to and 6to, step 5 (18 November 2026, branch `grados`): the 4to and 6to chivos (`img/chivo-4to-*.svg`, `img/chivo-6to-*.svg`, three poses each) beside the 5to files, pixel for pixel the approved round 3 of the family review page.
- 4to and 6to, step 6 (18 November 2026, branch `grados`): migration `grados_4to_6to` written into `supabase/schema.sql` (the grade on `students` and `pruebas`, existing rows 5to; `save_prueba` saves it and refuses answers of another grade; `tabla_posiciones` one board per grade with `p_grado`, 5to by default) and into `tests/mock-supabase.js`. Dry-run against the live data (all undone).
- 4to and 6to, step 7 (18 November 2026, branch `grados`): the app for every grade: the grade step after the nickname, the grade switch in Configuración, each grade's colours, landscape, chivo and logo, per-grade questions (only the current grade's file is downloaded), progress, points and Tabla; the racha across grades; 7 new texts (140 fixed) and `gradosDisponibles` instead of `grado`. New `tests/test-grados.js` (50 checks); 9 test files, 750 checks.
- v0.2 step 5 (4 November 2026): result page with the launch tile and collapsible answer rows; points in the top bar grow as soon as an answer is correct (an abandoned Prueba returns to the saved total); the map shows no points; *Tabla de posiciones* (opt-in, points, this week / this month / always, whole grade or one Materia, top 8 plus own row) and «Tu progreso»; main page with seven tiles (*Todo 5to* double width); *Configuración* opens from the name and gear in the top bar and holds the leaderboard switch. `tests/test-step5.js`: 65 checks.
- v0.3 (8 November 2026, interface revamp, built on the branch `v03` and merged here at release): navigation rail (Pruebas, Progreso, Tabla, Ayuda, Configuración; a bottom bar on phones, hidden during a Prueba) and an information area with sound and the points chip; deep grade and Materia backgrounds, no notebook grid, no dark mode; logo v2 and the chivo (decorative, no lines; Profe Ariel retired); login as a split screen; nickname screen with the board switch on by default (`tablaPorDefecto`); main page with four Materia tiles and *Todo 5to*; *Ayuda*; Materia screen with Tema icons (Ciencias); Prueba intro and result as the two sides of a game card; question with the feedback below the options; «Mis respuestas» as its own screen; maps in the Materia colour scale (Todo 5to with all 48 Temas named; one Materia with a bar and percentage per Tema); *Tabla* with «Posiciones» (medals) and «Mi práctica». Subtemas are no longer shown to students (still recorded). No database change. Tests rewritten for the new screens: 570 checks, including touch areas of 56 px and WCAG contrast on every screen.
- Rachas y puntos and the *Tabla* redesign (17 November 2026, built on the branch `rachas`): the racha on the main page («N días seguidos» with the flame; weekends never break it) or a personal message; bonus points (aciertos seguidos: +10 from the 7th correct answer in a row; +50 each time the racha reaches a multiple of 5 days, shown as a sticker on the result card), worked out and stored by `save_prueba` (migration `bonos_racha_aciertos`); points by scope (the chip with the scope icon, Tema points on the tiles, the intro and result cards); the Todo map card as one button and its key as one scale; the *Tabla* lists everyone who joined, with the filters in a column (tablet in landscape) or behind a filter button with a panel. `tests/test-rachas.js`: 69 checks.
- Tema names without hyphens (13 December 2026, bug fix, branch `temas-sin-guion`): the Tema tiles of the Materia screen no longer split a word with a hyphen; a word that does not fit goes whole to the next line, «1830–1859» stays whole, and a single word wider than its tile («Proporcionalidad» on a 360 px phone) gets smaller type, down to 13 px.
