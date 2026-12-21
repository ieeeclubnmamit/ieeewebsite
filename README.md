<<<<<<< HEAD
# IEEE NMAMIT Student Branch Website

## Tech Stack
- React 18
- Vite
- Tailwind CSS (v3.4)
- React Router v6
- Lucide React

## How to Run
1. `npm install`
2. `npm run dev`

## Ownership Table
| Feature | Owner |
|---------|-------|
| Base, Routing, CSS Utilities | Dev A |
| Navbar, Hero | Dev A |
| Intro, FeaturedEvents, Cards | Dev B |
| JoinCTA, Footer, Data files | Dev B |

## Branch Workflow
- `main` is stable.
- Create feature branches: `feat/feature-name`
- Merge via Pull Request. Do not overwrite base configurations (Tailwind, routing) if not owned.

## Placeholders to Replace
- [ ] `/images/favicon.svg`
- [ ] `src/data/events.js`
- [ ] `src/data/site.js`


---

## Design system notes (home page & inner pages)

The site uses a dark-first "engineering HUD" design: near-black `#06090C`, electric blue `#0090FF`, paper `#EBE8E4`, heavy italic **Inter Tight** headings, slanted frames, wireframe art and blue diagonal cuts. A light (paper) theme follows the theme toggle.

**Things you should edit / replace**

| What | Where |
| --- | --- |
| Hero artwork (IEEE logo in the blue circle) | `src/components/ds/LogoArt.jsx` |
| Home stats (15+ events, 60+ teams, 36h hackathon) | `src/components/landing/ImpactSection.jsx` (`STATS`) |
| Featured event on the home page (next upcoming event, flagship first) | picked automatically from `src/data/events.js` |
| Hero coordinates | `src/components/landing/LandingHero.jsx` |
| Societies shown on the home page | `src/data/societies.js` |
| Contact phone (marked TODO) | `src/data/site.js` |
| Colours / fonts / corner radius | `tailwind.config.js`, `src/index.css` |

**Reusable building blocks** (`src/components/ds/`): `WireCanvas` (torus / globe / mountain), `CampusArt`, `Ticker`, `PageDecor` (backdrop for every inner page), and `Primitives` (`SectionTitle`, `MonoLabel`, `ArrowLink`, `BlueCut`, `Crosshair`, `Corner`). Use the CSS classes `.display`, `.skew-frame` / `.unskew`, `.hud-card`, `.grain`, `.paper-bg` for the same look elsewhere.

**Accessibility**: skip-to-content link, visible focus rings, `prefers-reduced-motion` support (animations and wireframes freeze), keyboard-reachable societies scroller.

---

## Opening sequence & scrollytelling

| What | Where / how to tune |
| --- | --- |
| **Opening loader** (000→100 counter, liquid-fill logo, logo fly-through, column curtain). Plays once per browser session; click or Esc skips. | `src/components/Preloader.jsx`. To see it again: clear the `ieee-intro-seen` key in *sessionStorage* (or open a new tab). |
| **Pinned hero story** (headline dissolves → blue circle expands to fill the screen → 4 beats: Innovate / Build / Connect / Lead → hands off to "Who we are"). Desktop ≥1024px only; phones get a lighter version. | `src/components/landing/LandingHero.jsx` — beats are the `BEATS` array; length of the scroll is `end: '+=420%'`. |
| **Rolling countdown** (digits climb from 00 to the real time, then tick live) | `src/components/landing/RollingCountdown.jsx` (uses the next upcoming event in `src/data/events.js`). |
| **Scroll-driven Impact counters** (section pins; numbers follow your scroll) | `src/components/landing/ImpactSection.jsx` (`STATS`, `end: '+=170%'`). |
| **Events page**: floating *Filters* button + slide-in panel, uncropped posters in notched frames | `src/components/events/` |

All of these respect `prefers-reduced-motion` (animations and pinning are skipped) and are disabled/simplified on phones.

---

## Sign-in popup & forms

- **Sign-in / create account / reset / member-QR** popup: `src/components/AuthModal.jsx` (split layout: artwork panel + form panel). All Firebase/QR logic is unchanged — only the markup and animation were redesigned. The artwork is the shared `ds/LogoArt` component.
- **Form fields**: `src/components/FloatingLabelInput.jsx` (mono caption, icon cell, accent bar on focus). The event-registration and profile forms use the same field language via their own Tailwind classes.
- The old unused `src/pages/AuthPage.jsx` was removed (the popup handles `/login` and `/register`).
=======
# ieeewebsite
>>>>>>> ac00747bc8b25b672348248ffd705e127f4dc7d3
