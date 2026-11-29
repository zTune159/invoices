# Invoices — iPhone home-screen app

Makes the monthly VAT invoice (same layout as the Invoice123 template, without its footer) as a PDF on your iPhone. Works offline once installed.

## Every month (1st, reminder is in Google Calendar at 09:00)

1. Open **Invoices** from the home screen.
2. Check the amount (pre-filled with last month's) and change it if needed.
   Number, dates and service month are filled in automatically:
   - number: next in the year's series (`2026 4` … then `2027 1` in January)
   - invoice date: the 1st of the month · payment term: +7 days
   - "Invoice for services provided in" the previous month
3. Tap **Create PDF** → in the print sheet tap the **share icon** → **Save to Files**.
4. Every few months: **Settings → Export backup** (save it to Files or iCloud Drive).

Everything is editable before creating. The app warns if the number already exists.

## What's in this folder

| File | Purpose |
|---|---|
| `index.html`, `styles.css`, `app.js` | The app |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support + home-screen icon |
| `private/invoices-backup-start.json` | **Your personal data** (seller, buyer, IBAN, invoice 2026 3). Never upload this. |

Your name, IBAN and client details are **not** in the app code. They live only on the phone (imported from the backup file), so the public GitHub repository holds no personal data.

## One-time setup

### 1. Publish on GitHub Pages (free)

1. Sign in at github.com and create a new **public** repository, e.g. `invoices`.
2. In the repo: **Add file → Upload files**, and drag in:
   `index.html`, `styles.css`, `app.js`, `sw.js`, `manifest.webmanifest` and the `icons` folder.
   **Do not** upload the `private` folder.
3. **Settings → Pages** → Source: *Deploy from a branch* → Branch `main`, folder `/ (root)` → Save.
4. After ~1 minute the app is at `https://<your-username>.github.io/invoices/`.

**Live address: https://ztune159.github.io/invoices/**

### 2. Install on the iPhone

1. Open that address in **Safari** → Share → **Add to Home Screen**.
2. AirDrop `private/invoices-backup-start.json` from the Mac to the iPhone (save it in Files).
3. Open **Invoices** → **Settings** → **Import backup** → pick the file.
   Your details and invoice 2026 3 are loaded; the next invoice will be **2026 4**.

## Changing the app later

Edit files here, then re-upload the changed files to GitHub. Also bump `VERSION` in `sw.js`
(e.g. `invoices-v4`) and `APP_VERSION` in `app.js` to the same number. Phones pick up the update the next time the app is opened (Settings shows the version).

To test on the Mac: `python3 -m http.server 8765` in this folder, then open http://localhost:8765.
