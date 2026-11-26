# wedding-seating-planner

wedding seats planner app for general use. open sourcing it just for laughs. why is planning for wedding so tough?

A free, private, **to-scale** wedding seating planner that runs in the browser. No accounts, no server: your plan stays on your device and in the `.seatplan` file you save.

See [docs/SPEC.md](docs/SPEC.md) for the full product spec and build phases.

**Using the app? Read [docs/LIMITATIONS.md](docs/LIMITATIONS.md) first.** It covers saving and backups, privacy, scale accuracy, what the check-ups do and don't cover, and other things worth knowing.

## What works today (build phase 1)

- **Design mode:** upload a floor plan (PNG/JPG/SVG/PDF), set its scale by clicking two points and typing the real distance, or draw/size the room yourself.
- **Tables:** round (diameter or circumference), rectangle, square, oval, half-moon, serpentine and cocktail. Seat counts are suggested from the table size and chair spacing, with "cramped" and "overlapping" warnings. Table sizes live in a per-plan library, with an optional count of how many the venue owns.
- **Fixtures:** about 35 scaled fixtures, including AV (screens, speakers, AV desk), the reception desk, toilets, the bride's and groom's rooms, stage, dance floor, bar, buffet, gift/angpao table, doors and fire exits (with a clear zone), pillars and more. Rooms elsewhere in the venue can be listed as "off-plan" entries.
- **Labels:** table numbers with skipped numbers (e.g. 4, 13), custom names, VIP tables, and one-click renumbering.
- **Multiple layouts per wedding** (Ceremony, Reception…), sharing one guest list.
- **Seating mode:** quick-add guests ("John Tan +1"), paste from Excel or Google Sheets, or import CSV/XLSX with column mapping. Seat guests by dragging a name onto a table or chair, or tap a name then tap a table on a tablet. Guests can be coloured by side, group, dietary or RSVP, and filtered so non-matching guests fade. Each table shows a seated/total counter, and check-ups flag over-full tables and declined guests who still have a seat.
- **Saving:** autosave in the browser, a `.seatplan` bundle file (one zip holding everything), undo/redo, and named versions.
- **Exports:** XLSX, PNG, and print/PDF (floor plan fitted to the page or at a true scale such as 1:100, per-table lists, an alphabetical "find your seat" list, and a caterer summary).

## Build phase 2 (smart helpers)

- **Generate a layout** that fits the room: Chinese banquet (VIP table at the head of the march-in aisle, stage), Western rounds (head table, dance floor), long/family-style tables joined end to end, or cabaret (open side facing the stage). It builds around an existing stage and warns when the guests won't fit.
- **Theatre rows** for ceremonies: centre or side aisles, row spacing, reserved front rows (bride's family on the left, groom's on the right), row labels that skip I and O, and seat numbers that continue across the aisle (A1…A30).
- **Auto-seat** fills only empty seats and never moves anyone you placed. It keeps households, plus-ones and keep-together groups at one table, follows keep-apart and seat-near rules, and seats groups at neighbouring tables. An undo bar appears afterwards.
- **Re-importing an updated guest list** matches guests by ID, then by exact name, then by close spelling. A review screen lists who changed, who's new and who's missing before anything is saved, and everyone's seat is kept.
- **Spacing check-ups:** tables closer than the minimum gap, chairs colliding, tables blocking doors and fire exits, tables outside the room, and tables on top of pillars or bars. Each one is highlighted on the plan.

## Build phase 3 (Programme & Day-of)

- **Programme mode** holds the order of service for each event (tea ceremony, ceremony, reception…).
  - Start from a template (Chinese wedding dinner, Western reception, ceremony, tea ceremony) or a blank list.
  - Times flow automatically: change a duration and everything after it shifts. You can pin an item to a fixed time, and overlaps and breaks are flagged.
  - Each item can have the people responsible, a location linked to a fixture on the floor plan, AV and music cues, notes for the crew, and its own wording for guests.
  - A people list catches the same person spelled two ways ("Uncle Tan" vs "Uncle Tann") so their sheets aren't split.
- **Order of service drawer:** a read-only view you can open from any mode, with now and next highlighted.
- **Printouts:**
  - A full run sheet (time, what, who, where, AV), one A4 landscape page per event.
  - A pretty A5 guest programme showing only items marked for guests.
- **Day-of mode:**
  - A live now/next view and a guest-seat finder for the couple's phone.
  - **Send to crew** creates one self-contained HTML file per person, plus a reception-desk sheet (guest search with tables and seats, dietary needs optional) and a full run sheet. The files open offline on any phone; each person's parts are starred and summarised at the top, and now/next updates live on the day. They can include the floor plans with names.
  - Files download as a zip, or go straight to WhatsApp/email through the phone's share sheet where supported. You're warned when plans have changed since you last sent sheets.

## Build phase 4 (advanced import & polish)

- **CAD (.dxf) floor plans** load to scale automatically using the drawing's own units, covering lines, polylines with arcs, circles, ellipses, splines, text and blocks. If a DXF doesn't declare its units, you're asked to set the scale. DWG files show a guide to converting them.
- **Straighten a photo taken at an angle:** click the room's four corners and enter its real width and length. The photo is warped to a top-down view, exactly to scale, and the room outline is set to match.
- **Editable data inside a picture (opt-in):** a PNG export can carry the whole plan, so "Open…" can turn the picture back into a plan. It's off by default with a privacy warning, because the file would contain every guest's details. PDFs are made by the browser's print window and can't carry editable data; keep the plan file for that.
- **Venue templates (`.seatvenue`):** save a layout's room, floor plan, fixtures and tables with no guests. Opening one lets you add it as a layout to your plan or start a new plan from it.
- **Installable and offline:** the app installs as a PWA and keeps working with no network after the first visit. The installed app (Chromium browsers) opens `.seatplan` and `.seatvenue` files when you double-click them.
- **First-run wizard:** start a plan in three steps (names, date and units; floor plan, room size or "not sure"; reception style and guest count, plus an optional ceremony and order of service), explore a **sample wedding**, or open a file.

All four build phases in [docs/SPEC.md](docs/SPEC.md) are now implemented.

## Develop

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run e2e        # browser tests (Playwright; run `npx playwright install chromium` once)
npm run build
```

> Windows note: run `npm test` from a shell whose current directory uses an upper-case drive letter (`C:\…`). A lower-case `c:\…` path makes Vitest load itself twice and fail with "Cannot read properties of undefined (reading 'config')".
