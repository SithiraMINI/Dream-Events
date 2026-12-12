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
- **Inner pages:** Our story, Packages, Investors & sponsors, Reservation (prepares an email or WhatsApp message) and 404. All of them use the same ambient 3D scene, with a butterfly beside each page hero.

Accessibility and performance:

- Respects `prefers-reduced-motion`: the 3D scene stays still and the flythrough becomes a normal stacked layout.
- Falls back gracefully if WebGL is unavailable.
- Adaptive resolution and lighter scenes on phones.
- All fonts, images and scripts are self-hosted, so the site runs under a strict Content-Security-Policy.

## Project layout

```
public/                 ← everything that gets deployed
  index.html            home (3D hero, flythrough, services, film, gallery, packages, about, contact)
  story.html  packages.html  investor-relations.html  reservation.html  404.html
  pitch-deck.html       investor / Ventra IIT pitch deck (styles compiled locally)
  css/site.css          design system and all components
  js/main.js            UI: loader, nav, reveals, tilt, gallery, lightbox, film, reservation form
  js/photos.js          photo library (titles, categories, alt text)
  js/scene.js           bundled 3D scene (built from src/scene, do not edit by hand)
  assets/photos/        50 event photos in 3 sizes (-sm / -md / -lg .webp)
  assets/brand/         logo cut-outs and icons
  assets/film/          compressed brand film (6 MB, was 50 MB) and stills
  assets/fonts/         Cormorant Garamond + Manrope (self-hosted)
src/scene/              3D source: butterflies, photo cards, lanterns, beams, colour clouds, camera
```

## Run it locally

```bash
cd public && python3 -m http.server 8080
```

Then open http://localhost:8080.

## Change the 3D scene

The 3D code lives in `src/scene/` and is bundled into `public/js/scene.js`:

```bash
npm install
```

```bash
npm run build
```

- **Hero photos:** change the `data-photos` list on `<section id="hero">` in `index.html`.
- **Flythrough photos:** change each chapter's `data-photos` list. No rebuild needed.
- **Add a photo:** add it to `assets/photos/` (as `-sm`, `-md` and `-lg` versions) and to `js/photos.js`.

## Deploy (Vercel)

The site is hosted on Vercel. `vercel.json` sets everything up: Vercel runs `npm ci` and `npm run build` (which rebuilds `public/js/scene.js` from `src/`), then publishes `public/` with security headers, cache rules and the custom 404 page.

**First time (from the Vercel website):**

1. Sign in at vercel.com with GitHub.
2. **Add New → Project**, then import `SithiraMINI/dream-events`.
3. Leave every setting as it is (Framework Preset "Other"; `vercel.json` fills in the rest) and click **Deploy**.

After that, every push to `main` goes live automatically, and every other branch or pull request gets its own preview link.

**From the command line (optional):**

```bash
npx vercel
```

```bash
npx vercel --prod
```

To use your own domain, open the project on Vercel, go to **Settings → Domains**, and follow the DNS steps it shows.

## Credits

- Photography: One Click Events (Mihiraviye) and Team Southern Zone (Colours of Love), from the Dream Events album.
- Business details, packages and contacts are from the Dream Events description. No prices are published; all packages are quoted personally.
