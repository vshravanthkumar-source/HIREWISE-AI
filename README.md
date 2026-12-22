# HireWise AI

Candidate screening and recruiting intelligence workspace built with React, Vite, Express, Tailwind CSS v4, and Framer Motion.

## Opening Splash Animation (`IntroSplash`)

`src/components/IntroSplash.tsx` plays a royal 6.5-second product-story splash once per browser session before handing off to `src/components/LandingHero.tsx` (which links to sign-in via **Get started** and lets users replay the sequence via **Replay intro**).

### Tuning Timings

Every delay, duration, and lifecycle timeout lives in the single exported `TIMELINE` object at the top of `src/components/IntroSplash.tsx`:

- **Resume stack (`card1Start`–`card3Duration`, seconds):** Controls when the left, right, and center cards fly in.
- **Gold scan beam (`scanStart`, `scanDuration`, seconds):** Sets the top-to-bottom scan sweep across the stack.
- **Skill chips (`chipDelays`, seconds):** Tuple of pop-in delays for `"React"`, `"Python"`, `"SQL"`, and `"5+ yrs"`.
- **Score ring (`scoreStart`, `scoreDuration`, `targetScore`):** Controls the circular SVG draw and ease-out cubic count-up.
- **Winner moment (`winnerStart`, `winnerDuration`, `badgeStart`, seconds):** Lifts Card 3 with gold glow, dims Cards 1–2, and reveals `#1 MATCH`.
- **Stage exit & brand reveal (`stageExitStart`, `logoStart`, `ruleStart`, `taglineStart`, `enterButtonStart`, seconds):** Coordinates the handoff from the resume stack to the **HireWise AI** wordmark, gold rule, tagline, and **Enter** button.
- **Lifecycle (`fontTimeoutMs`, `autoExitMs`, `exitFadeMs`, milliseconds):** Caps font preloading wait time (`1500ms`), auto-exits after `10500ms` (or custom `durationMs` prop), and fades the overlay out over `800ms`.

### Session & Accessibility Behavior

- `src/hooks/useIntroSeen.ts` stores the session flag (`hirewise_intro_seen`) in `sessionStorage` wrapped in `try/catch` and exposes `resetSeen()` for replay.
- `prefers-reduced-motion: reduce` skips the overlay immediately and invokes `onFinish()`.
- Keyboard controls: `Escape` or `Enter` skips/exits; focus returns to the **Get started** button on the landing hero once dismissed.
- Brand tokens (`--color-navy`, `--color-navy-light`, `--color-royal-blue`, `--color-gold`, `--color-ivory`, `--color-muted`, `--font-playfair`, `--font-inter`) are defined in `@theme` inside `src/index.css` (Tailwind CSS v4).

## Scripts

- `npm run dev` — Run full-stack Express + Vite server on port 3000
- `npm run build` — Build production bundle
- `npm run lint` — Type-check with `tsc --noEmit`
- `npm test` — Run unit/component tests with Vitest
