# Seat Planner: limitations and good-to-know

Read this before you rely on Seat Planner for your big day. Most of it is about keeping your plan safe and knowing where the app's suggestions stop and your own judgement (or your venue's) takes over.

**The five things that matter most**

1. **Save your plan file often.** Your plan lives only in this browser until you save it. Browsers can clear it.
2. **Check the scale** after you upload a floor plan. Everything else depends on it.
3. **Spacing and exit warnings are guidance, not safety approval.** Your venue and local fire rules have the final say.
4. **Crew sheets don't update themselves.** If plans change, send fresh copies.
5. **Treat exported files as private.** Several of them contain your guests' names, and sometimes their dietary needs.

---

## 1. Saving, privacy and sharing

**Where your plan is kept**
- There are no accounts and nothing is uploaded. Your plan is stored inside the browser you're using, on that device only.
- **Browsers can delete that storage.** This happens when you clear your browsing data, use a private/incognito window, or (on Safari) don't open the site for about a week.
- **Use Save / Download often.** The `.seatplan` file it gives you is your real backup. The app reminds you if you haven't saved recently.

**Saving and moving between devices**
- In Chrome and Edge, **Save** keeps writing to the same file on your computer. Other browsers download a new copy each time, so keep the newest one.
- Your laptop, your tablet and your partner's phone don't share a plan automatically. To move a plan, save the file on one device and open it on the other.
- **There's no live co-editing.** If two people edit separate copies, their changes can't be merged; whichever file you open last is what you get. Agree on one person editing at a time, and pass the file along.

**Undo and Versions**
- Undo history is lost when you reload or close the page.
- For restore points that last, use **Versions** (e.g. "Before Mum's changes"). Versions are stored inside your plan file, so the file grows over time; delete old versions you don't need.

**Privacy**
- The app has no analytics or tracking.
- These exports contain guests' names, so treat them as private:
  - plan files
  - spreadsheets
  - crew sheets
  - the reception-desk sheet
  - pictures with names
- **"Include editable plan data" in a PNG export** hides your *entire* plan inside the picture, including every guest's details, phone numbers and notes. It's off by default. Only turn it on for your own backups, never for pictures you send to vendors.

## 2. Floor plans and scale

**Uploading a floor plan**
- **The scale is only as good as your two calibration points.** Pick two points far apart, such as both ends of a long wall, and type their real distance accurately.
- Use the "a door would be about…" sanity check: if doors look far too big or small, set the scale again.
- **PDF floor plans** are turned into a picture one page at a time. On very large or very detailed PDFs, fine detail may look blurry when you zoom right in.
- **DWG (AutoCAD) files can't be opened.** Ask the venue for a PDF or DXF, or convert the DWG yourself (the app shows you how).

**DXF (CAD) files**
- A DXF opens to scale automatically if the drawing says which units it uses. If it doesn't, you'll be asked to set the scale.
- Walls, lines, circles, arcs, curves, simple text and blocks are drawn. These are **not** shown:
  - hatching and fills
  - dimension lines
  - 3D objects
  - drawings linked in from other files
  - layer colours
- Objects far away from the main drawing may be cut off.
- DXF import has so far only been tested on simple drawings. Real venue files vary, so compare the result with the original.

**Straightening a photo**
- The room must be roughly rectangular, and all four corners must be visible in the photo.
- Curved-looking walls caused by wide-angle or fish-eye lenses are not corrected.
- The straightened image is limited to about 3000 pixels across, so very large rooms lose some fine detail.

**Other floor-plan limits**
- You can't rotate the floor-plan image inside the app. Rotate it before uploading if needed.
- In feet and inches, lengths are shown rounded to the nearest inch.

## 3. Tables, layouts and the room

**Seat counts**
- Suggested seat counts assume a 45 cm chair with a 10 cm gap. Real chairs vary, so change this in ⚙ Settings to match your venue.
- "Comfortable" and "squeezed" are estimates, not guarantees.

**Spacing check-ups**
- The check-ups flag:
  - tables too close together
  - chairs colliding
  - tables blocking exits
  - tables sticking out of the room
  - tables sitting on pillars or bars
- **They are not a fire-safety or building-code check.** Always confirm the final layout with your venue.
- Exits are only checked if you've placed **Door** or **Fire exit** fixtures on the plan.

**Generate a layout and theatre rows**
- **Generate a layout** places tables on a simple grid inside the room's outer rectangle. It doesn't work around pillars, odd-shaped (e.g. L-shaped) rooms or fixtures other than the stage, dance floor and aisle.
- Always look over the result and move tables as needed. If not everything fits, it tells you how many tables are missing.
- The theatre row generator makes straight rows only; curved rows aren't supported.

**Fixtures and layouts**
- Fixtures (screens, speakers, toilets…) start at typical sizes. Change them to the real sizes if they matter.
- Some things were deliberately left out:
  - 3D view
  - screen sightline checks
  - speaker coverage
  - cable runs
- Each layout is one floor plan. Rooms on other floors or elsewhere in the venue are listed as **"elsewhere in the venue"** markers, not drawn.

## 4. Guests and seating

**Auto-seat**
- Auto-seat only fills empty seats and never moves anyone you placed yourself.
- It's a helper, not a perfect solver. It follows households, groups and your keep-together/keep-apart wishes as well as it can. "Seat near" is a preference, not a promise.
- By default it skips:
  - VIP/main tables
  - reserved rows
  - guests who haven't replied

  There are tick boxes to include them.
- Declined guests are never seated.

**Re-importing an updated guest list**
- Guests are matched by Guest ID, then by exact name, then by **similar spelling**. Similar-spelling matches can be wrong (e.g. two different people called "Jon Tan" and "John Tan"), so check the review screen before applying.
- For matched guests, the spreadsheet's spelling of the name replaces yours. Untick a guest in the review screen to keep yours.
- Only the columns you mapped are updated, so a sheet without a Dietary column won't erase dietary info.
- A "Table" column seats guests in the **layout you're currently viewing** only.

**Plus-ones and names**
- Unnamed plus-ones are called "Name's guest". Rename them when you know who's coming.
- Names on the plan are shortened when you zoom out. Theatre rows show first names only; zoom in to read more.
- Guests seated at a table without a specific chair fill the free chairs in guest-list order.
- Search matches the letters or characters you type. Chinese names aren't found by typing their pinyin.

## 5. Order of service and day-of sheets

**Now / next**
- "Now / next" only works once you've set a **date** on each event. It uses the phone or computer's own clock and time zone.

**Crew sheets**
- **Crew sheets are snapshots.** After any change to the programme or seating, send fresh copies. The app warns you that sheets are out of date, but only in the browser you sent them from.
- People are matched by name. Two different people with exactly the same name share a sheet, so add a role (e.g. "Tan (MC)").
- The **reception-desk sheet** lists every attending guest's name and seat, plus dietary needs if you ticked that option. Give it only to the people running the desk.

**Opening and sending sheets**
- Sheets with floor plans are a few hundred KB each. Untick "Include floor plans" for smaller files.
- Some email services block `.html` attachments. WhatsApp or a shared drive usually works.
- On an iPhone, open the sheet from the Files app so it opens in Safari, not a preview.
- The **Share…** button only appears on browsers that can share files, mostly phones. Otherwise sheets download as a zip.

## 6. Printing and exporting

**Printing and PDFs**
- PDFs are made through your browser's print window: choose **Save as PDF**.
- For true-scale prints (e.g. 1:100), print at **100% / Actual size**, not "Fit to page". Check your printer doesn't shrink it.
- If a true-scale plan doesn't fit the paper, choose bigger paper, a smaller scale, or "Fit to page".
- PDFs (and printouts) can't be opened back up for editing. Keep your plan file for that.
- Printing uses your device's fonts. Names in Chinese, Tamil and other scripts print correctly on most devices; very old devices may lack those fonts.

**Other exports**
- Floor-plan pictures are capped at about 5000 pixels across.
- Spreadsheet exports can be re-imported to update guests and seats (see "Re-importing" above).

## 7. Devices, browsers and offline use

**Devices**
- **Editing is designed for a laptop, desktop or tablet.** On a phone, use it mainly for viewing, the guest finder and the day-of view; editing works but is cramped.
- So far the app has mainly been tested in desktop Chrome. Safari, Firefox, iPad and Android phones should work but haven't been fully tested yet. Please report anything odd.

**Installing and offline use**
- **Installing:** use Chrome or Edge on a computer or Android ("Install app"), or Safari on iPhone/iPad (Share → Add to Home Screen).
- Double-clicking a `.seatplan` file to open it only works in the installed app on Chrome or Edge.
- **Offline:** after your first visit, the app keeps working with no internet. Updates download in the background and apply the next time you reload while online.

**Performance and language**
- Very large plans (hundreds of tables or well over 1,000 guests) may feel slow on older devices.
- The app's own text is in English only. Guest names can be in any language.

---

*This list covers everything built so far: the to-scale planner, smart helpers, order of service and day-of sheets, and advanced import and offline use. It will be updated as things change.*
