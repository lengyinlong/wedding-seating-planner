# wedding-seating-planner

wedding seats planner app for general use. open sourcing it just for laughs. why is planning for wedding so tough?

A free, private, **to-scale** wedding seating planner that runs in the browser. No accounts, no server: your plan stays on your device and in the `.seatplan` file you save.

See [docs/SPEC.md](docs/SPEC.md) for the full product spec and build phases.

## What works today (build phase 1)

- **Design mode:** upload a floor plan (PNG/JPG/SVG/PDF), set its scale by clicking two points and typing the real distance, or draw/size the room yourself.
- **Tables:** round (diameter or circumference), rectangle, square, oval, half-moon, serpentine and cocktail. Seat counts are suggested from the table size and chair spacing, with "cramped" and "overlapping" warnings. Table sizes live in a per-plan library, with an optional count of how many the venue owns.
- **Fixtures:** about 35 scaled fixtures, including AV (screens, speakers, AV desk), the reception desk, toilets, the bride's and groom's rooms, stage, dance floor, bar, buffet, gift/angpao table, doors and fire exits (with a clear zone), pillars and more. Rooms elsewhere in the venue can be listed as "off-plan" entries.
- **Labels:** table numbers with skipped numbers (e.g. 4, 13), custom names, VIP tables, and one-click renumbering.
- **Multiple layouts per wedding** (Ceremony, Reception…), sharing one guest list.
- **Seating mode:** quick-add guests ("John Tan +1"), paste from Excel or Google Sheets, or import CSV/XLSX with column mapping. Seat guests by dragging a name onto a table or chair, or tap a name then tap a table on a tablet. Guests can be coloured by side, group, dietary or RSVP, and filtered so non-matching guests fade. Each table shows a seated/total counter, and check-ups flag over-full tables and declined guests who still have a seat.
- **Saving:** autosave in the browser, a `.seatplan` bundle file (one zip holding everything), undo/redo, and named versions.
- **Exports:** XLSX, PNG, and print/PDF (floor plan fitted to the page or at a true scale such as 1:100, per-table lists, an alphabetical "find your seat" list, and a caterer summary).

Coming next: presets and auto-layout, the theatre row generator, auto-seat rules, smart-merge re-import, the Programme (order of service) and Day-of modes, DXF import, and an installable offline PWA.

## Develop

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run e2e        # browser tests (Playwright; run `npx playwright install chromium` once)
npm run build
```

> Windows note: run `npm test` from a shell whose current directory uses an upper-case drive letter (`C:\…`). A lower-case `c:\…` path makes Vitest load itself twice and fail with "Cannot read properties of undefined (reading 'config')".
