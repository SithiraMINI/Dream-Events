# Dream Events — immersive 3D website

The website for **Dream Events**, an event production and artist management company from Sri Lanka's Southern Province (concerts, cultural festivals, corporate events and weddings).

The site is light blue and white in the brand's teal-to-navy colours, and it is built around real-time 3D (three.js / WebGL):

- **3D intro and hero:** the 3D butterfly from the logo flies in and hovers, with real event photos orbiting it. Floating photos can be clicked to open them full size. Sky lanterns (a nod to Mihiraviye) and soft bokeh drift in the background, and the scene follows the mouse (or the phone's tilt).
- **"Step inside our events" flythrough:** scrolling flies the camera through five chapters of the photo album: Lantern nights, On stage (with sweeping stage beams), Colours of Love (Holi colour clouds), The details, and a closing butterfly swarm with a call to action.
- **3D components everywhere else:**
  - tilting glass service cards with glare
  - a 3D coverflow gallery of all 50 photos (drag, swipe, arrow keys, filters, grid view, lightbox)
  - flip cards for the package categories
  - a brand film that untilts in 3D as you scroll
  - a parallax photo stack
- **Event-company platform** (needs the free Supabase setup in [SETUP.md](SETUP.md)):
  - booking wizard with an availability calendar
  - My account for clients: booking status, plan, proposal, payments, documents, messages with the team, tickets and invitations
  - team dashboard: bookings, calendar, enquiries, events and tickets, door check-in by QR, reviews, venues, payments, team roles
  - PayHere deposits, balances and ticket sales, with QR tickets
  - online invitations with RSVPs and meal choices
  - reviews (checked by the team before they appear) and the venues & partners directory
- **Without any setup:** case studies, blog, FAQ, planning checklist, chat assistant (answers common questions and takes call-back requests) and WhatsApp buttons.
- **Three languages:** English, Sinhala (`/si/`) and Tamil (`/ta/`).
- **Welcome screen:** a swarm of butterflies gathers into the Dream Events logo.

Accessibility and performance:

- Respects `prefers-reduced-motion`: the 3D scene stays still and the flythrough becomes a normal stacked layout.
- Falls back gracefully if WebGL is unavailable.
- Adaptive resolution and lighter scenes on phones.
- All fonts, images and scripts are self-hosted, so the site runs under a strict Content-Security-Policy.

## Project layout

```
src/pages/              one HTML file per page (front matter at the top: title, description, scene, script)
src/layout/ src/partials/  shared page frame, header, footer, chat, welcome screen
src/content/blog/       blog posts in Markdown
src/app/                browser code: booking, account, dashboard, payments, planner, invitations, assistant
src/scene/              3D scene: butterflies, photo cards, lanterns, stage beams, colour clouds
src/i18n/               Sinhala and Tamil text (si.json / ta.json for pages, ui.*.json for messages)
public/                 CSS, photos, logo, film, fonts (copied as they are)
api/payhere/            Vercel functions that start and confirm PayHere payments
supabase/migrations/    the database: tables, security rules, functions
scripts/build.mjs       builds everything into dist/ (all three languages)
tests/db.test.mjs       database security checks
```

## Run it locally

```bash
npm install
```

```bash
npm start
```

Then open http://localhost:8090. For the database, payments and the rest, see [SETUP.md](SETUP.md).

## Change things

- **Text on a page:** edit the file in `src/pages/`. Then add the Sinhala and Tamil versions to `src/i18n/si.json` and `ta.json` (the build lists anything missing in `dist/_i18n-missing.json`).
- **A blog post:** add a Markdown file to `src/content/blog/` (copy the top of an existing one).
- **Events, venues, reviews, bookings:** use the team dashboard at `/admin`. No code needed.
- **Photos:** add them to `public/assets/photos/` (as `-sm`, `-md` and `-lg` .webp) and to `src/app/photos.js`.

## Deploy (Vercel)

`vercel.json` sets everything up: Vercel runs `npm ci` and `npm run build`, then publishes `dist/` with security headers, cache rules and the 404 page. Every push to `main` goes live; every other branch gets a preview link. The settings and keys to add are in [SETUP.md](SETUP.md#2-vercel-the-live-website).

## Credits

- Photography: One Click Events (Mihiraviye) and Team Southern Zone (Colours of Love), from the Dream Events album.
- Business details, packages and contacts are from the Dream Events description. No prices are published; all packages are quoted personally.
