# Wedding Seating Planner — Product Spec

## Context
Empty repo (`LICENSE` Apache-2.0, `README.md`). Goal: a free, public, **zero-friction** web app for couples to design a to-scale venue layout and seat guests, plus an order of service. Gap in market: planner tools (Social Tables, Prismm/AllSeated) are accurate but heavy; couple tools (Zola, The Knot, Table Planner) are easy but not to scale. This app = accurate *and* easy. Guiding principle from user: **reduce as much friction as possible for couples.**

## Decisions (signed off in interview)

**Users & platform**
- Couples first; planners/venues served via files and venue templates.
- Free public tool, **no login, no server, no analytics**. Static hosting (Cloudflare Pages proposed default).
- Edit on desktop/laptop + tablet (touch: pinch-zoom, long-press, large handles); phone = view/Day-of.
- Units: metric or imperial per plan; stored internally in **mm**.
- English UI; full Unicode names (search + PDF fonts). WCAG 2.2 AA for non-canvas UI.
- Stack: React + TypeScript + Vite, Konva (react-konva) canvas, Zustand state, PWA.

**Storage & files**
- Autosave to IndexedDB; "Save to file" (File System Access API on Chromium, download elsewhere); backup reminder after X days (Safari evicts storage).
- Native **single-file bundle** `*.seatplan` (proposed ext) = zip: `manifest.json` (schema version), `plan.json`, `assets/` (floor plans, images). Versioned migrations.
- Undo/redo (session) + named snapshots stored in bundle.
- Exports: PDF/print, CSV/XLSX, PNG/SVG, venue template (room+fixtures, no guests).
- Re-import: bundle (lossless), XLSX/CSV (guests + seats via smart merge), PDF/PNG/SVG only if exported with opt-in "include editable plan data" (privacy).

**Modes (4)**: Design · Seating · Programme · Day-of.

**Design mode**
- Floor plan: upload PNG/JPG, PDF (choose page), SVG, DXF (auto units). DWG → in-app guide to convert to DXF/PDF (LibreDWG is GPL; keep Apache-2.0).
- Scale calibration: click 2 points + real distance, with sanity check; phone photos: 4-corner perspective correction + room W×L.
- No file: draw room by dimensions, add walls/corners, doors, pillars.
- Multiple layouts per wedding (Ceremony, Tea ceremony, Reception…), shared guest list, separate assignments; each layout one canvas; other rooms/floors via **off-plan markers**.
- Table types library per plan (define once; optional venue-owned quantity → warn if exceeded; per-table override). Shapes: round (diameter; circumference accepted), rectangle, square, oval, serpentine/half-moon (inner radius, arc, chair side), cocktail (no seats).
- Seat count auto-suggested from size + chair width (default 45cm) + gap (15cm); user override with "cramped" warning.
- Labelling: auto-number with skip list (e.g. 4, 13), click-to-renumber, custom names ("Table 1 – Rose"), VIP/Main.
- Fixtures (scaled icons/areas, label, rotation, notes): receptionist, toilets, screens, speakers, AV desk; structure (doors, fire exits, pillars, walls, windows, stairs/lift, power); stage, dance floor, DJ/band, march-in aisle, photo backdrop, **bride's room, groom's room**; bar, buffet, cake, kitchen/service door, waiter stations; gift/angpao table, photo booth, guestbook, kids' corner, wheelchair spots. AV = icons only (no sightlines/cables).
- Presets that **auto-generate** a layout to fit the room from guest count: Chinese banquet, Western rounds, long/family tables, cabaret; theatre generator (rows, seats/row, aisles, spacing, seat numbering).
- Soft, configurable spacing warnings (table gap ~1.5m, door/exit clear zones).

**Seating mode**
- Guest input: paste from spreadsheet, CSV/XLSX upload (column mapping), quick type ("John Tan +1"), RSVP-site CSV exports.
- Fields: side, group, household (+ household display label), dietary/allergies, RSVP, plus-ones (named/unnamed), child/high chair, elderly, wheelchair.
- Re-import = smart merge (ID column → name → fuzzy), review screen new/changed/missing; seating preserved; declined-but-seated flagged.
- Banquet: drop on table = seated at table; drop on chair = exact seat. Theatre: sides/reserved rows + optional exact seats.
- Auto-seat: rules (together/apart/near stage/near toilet), fills only empty seats, never moves manual (pinned) placements, preview → accept/undo; unmet rules = warnings.
- Canvas: names at chairs, fill counters (8/10, red over), colour by attribute, **filters** (dietary, RSVP, group, side…) dimming non-matches, tap/hover details.

**Programme mode**
- Order of service per layout/event: timeline with times + durations (auto-shift), owner (free-text names w/ autocomplete, case/space-insensitive), location linked to fixture, AV/music cues.
- Outputs: in-app side panel, printable run sheet, guest-facing programme, phone Day-of.

**Day-of**
- No server → "Send to crew": per-person self-contained offline **HTML** (now/next, their segments highlighted) + PDF; receptionist edition with guest search; re-send on changes.

**Print**: choose scale (1:50/1:100/1:200) + paper (A4/A3/Letter) + scale bar; or fit-to-page.

**Onboarding**: 3-step wizard (name & units → floor plan upload/draw/skip → style & guest count) or open sample wedding.

**Explicitly decided against**: accounts/login, cloud sync, share links/live co-editing, analytics, DWG parsing, AV sightlines/cable runs, multi-floor tabs in a layout, Chinese UI (v1), always-embedded data in exports.

## Build order (all built before public release; each runnable locally)
1. **Core**: project scaffold, data model (mm units, layouts, tables, fixtures, guests, assignments), bundle read/write + IndexedDB autosave, room drawing, image/PDF upload + 2-pt calibration, table types & shapes, seat suggestion, fixtures library, labelling, Design + Seating modes, guest paste/CSV/XLSX, drag-drop, filters/colours/counters, undo + snapshots, PDF/PNG/XLSX export.
2. **Smart helpers**: presets + auto-layout, theatre generator, auto-seat rules, smart-merge re-import, spacing/exit warnings, print at true scale.
3. **Programme & Day-of**: order of service editor, run sheet, guest programme, per-person offline HTML/PDF, receptionist lookup.
4. **Advanced**: DXF, SVG, perspective correction, opt-in embedded data, venue templates, PWA offline install, sample wedding, onboarding wizard.

Proposed libs: react-konva, zustand (+ immer/zundo for undo), JSZip, idb, pdfjs-dist (read), jsPDF/pdf-lib (write), SheetJS (xlsx), dxf-parser, Fuse.js (fuzzy), vite-plugin-pwa, Vitest + Playwright.

## Build status (2026-11-26)
All four phases implemented. Deviations from the original proposal:
- Default chair gap is 10 cm (not 15 cm) so a 1.8 m round suggests 10 seats, matching venues.
- PDF output uses the browser's print-to-PDF (renders any language); such PDFs cannot carry editable data — only PNG exports can (opt-in).
- SheetJS is installed from the official SheetJS CDN tarball (the npm copy is outdated and vulnerable).

## Open / proposed defaults
- App name and bundle extension (`.seatplan` proposed).
- Host: Cloudflare Pages (proposed).
- Default chair 45cm, gap 15cm, table gap 1.5m, exit clear zone 1.2m (proposed, editable).

## Risks
- Safari storage eviction → mitigated by file save + reminders.
- Wrong scale calibration silently ruins layout → sanity checks.
- PDF export with CJK fonts increases bundle size (lazy-load fonts).
- Scope is large; auto-layout & auto-seat algorithms are the hardest parts.

## Verification
- Unit tests (Vitest): unit conversion, seat-count math, calibration, bundle round-trip (export→import equality), smart merge, auto-seat constraints.
- E2E (Playwright): wizard → draw room → place tables → import CSV → seat → export bundle → reopen identical; touch emulation for tablet.
- Manual: run `npm run dev`, test on desktop Chrome/Safari, iPad, phone Day-of HTML offline.
