# Frontend: web, PWA and mobile

A frontend feels slow for four reasons: it downloads too much, it waits on requests in sequence, it renders more than it needs to, or it blocks the main thread. Check each one, measure it, and set a budget so it can't drift back.

Code structure and accessibility rules live in `CODE_QUALITY.md` (Frontend specifics); network and server rules live in `PERFORMANCE.md`.

## 1. Budgets (write them in `ARCHITECTURE.md`, check them in CI)
| Metric | Budget (public pages, mid-range phone, 4G) | Tool |
|---|---|---|
| LCP | < 2.5 s | Lighthouse CI, PageSpeed Insights, `web-vitals` in the field |
| INP | < 200 ms | `web-vitals`, Chrome DevTools Performance |
| CLS | < 0.1 | Lighthouse |
| JS shipped on first load | < 200 KB gzip per route (app shell), < 100 KB for landing pages | `size-limit`, `@next/bundle-analyzer`, `rollup-plugin-visualizer`, `source-map-explorer` |
| Time to interactive data | main screen shows real data in < 1 s after the shell | DevTools Network + Performance |
| Mobile cold start | < 2 s to first usable screen | Expo/React Native perf monitor, Xcode Instruments, Android Profiler |

- [ ] Budgets enforced: `size-limit` or `lhci autorun` in CI (`scripts/check.sh --full` runs them when they're configured).
- [ ] Field data collected (`web-vitals` → analytics) for public apps; lab numbers alone hide slow devices.

## 2. Bundle and loading
- [ ] Routes are code-split; heavy, rarely used parts (charts, editors, maps, date pickers, PDF, markdown) are lazy-loaded (`React.lazy`, `next/dynamic`, dynamic `import()`).
- [ ] No whole-library imports for one function (`lodash`, `moment`, icon packs, `date-fns` barrel imports); prefer the platform (`Intl`, `structuredClone`, `fetch`).
- [ ] No duplicate libraries doing the same job (two date libs, two HTTP clients, two state libs). Check the bundle analyzer.
- [ ] Server-only code (DB clients, secrets, big SDKs) can't end up in the client bundle (`server-only` package, separate folders).
- [ ] Third-party scripts (analytics, chat, ads) load `async`/`defer` or after interaction, and are counted in the budget.
- [ ] Source maps uploaded privately to error tracking, not served publicly in production.

## 3. Data fetching (the most common cause of a "laggy" app)
- [ ] **No waterfalls:** independent requests start together (`Promise.all`, parallel queries, route loaders), not one after another in nested components (`useEffect` → render child → child's `useEffect` → fetch).
- [ ] Data for a screen comes in as few requests as possible: one endpoint shaped for the screen, or batched queries. No N+1 from the client (fetching a list, then one request per row).
- [ ] A **client cache** owns server state (TanStack Query, SWR, RTK Query, Apollo): requests are deduplicated, cached with a sensible `staleTime`, and invalidated after mutations, instead of refetching everything on every mount.
- [ ] Mutations update the UI optimistically where it's safe, roll back on error, and invalidate only the affected queries.
- [ ] Stale requests are cancelled (`AbortController`, query cancellation) when inputs change; search inputs are debounced.
- [ ] Prefetch the next likely screen (link hover/viewport prefetch, `queryClient.prefetchQuery`) for key flows.
- [ ] Lists paginate or use infinite queries with cursors; never fetch "all rows" to filter on the client.
- [ ] Loading, empty, error and retry states exist for every query; errors don't leave a spinner forever.
- [ ] Polling has a reason, an interval that matches it, stops when the tab is hidden, and backs off on errors. Prefer SSE/WebSocket/realtime for live data.

## 4. Rendering
- [ ] State lives as low as possible; a keystroke in one input doesn't re-render the whole page. Global stores are split or use selectors.
- [ ] Context values that change often are not shared with large trees; split contexts or use a store with selectors.
- [ ] Expensive derived values are computed once per change (`useMemo`, selectors, server-side), not on every render. Memoisation (`memo`, `useCallback`) added where React DevTools Profiler shows wasted renders, not everywhere.
- [ ] Long lists (> 100 rows) are virtualised (TanStack Virtual, react-window, FlashList on mobile).
- [ ] No heavy sync work on the main thread during interaction (sorting/filtering thousands of rows, parsing big JSON, crypto): move it to the server, a Web Worker, or chunk it. `useTransition`/`useDeferredValue` for non-urgent updates.
- [ ] Effects have correct dependencies and cleanup (listeners, timers, subscriptions, observers): no memory leaks or double subscriptions.
- [ ] Animations use `transform`/`opacity`; no layout thrashing (reading layout then writing styles in a loop).

## 5. SSR, RSC and hydration (Next.js, Remix, Nuxt, SvelteKit, Astro)
- [ ] Each route's rendering mode is a choice: static/ISR for public, same-for-everyone pages; dynamic SSR only where data is per-request; client-only for highly interactive, private screens.
- [ ] Server Components / loaders fetch data in parallel on the server, close to the database; client components get only the props they need.
- [ ] `"use client"` sits on the smallest leaf that needs interactivity, not on the layout.
- [ ] No hydration mismatches (dates, `Math.random`, `window` checks during render); the console is clean.
- [ ] Caching is explicit (`revalidate`, `cache` tags, `Cache-Control`); private data is never cached as public.
- [ ] Streaming (`Suspense`, `loading.tsx`) shows the shell immediately while slow data loads.

## 6. Assets
- [ ] Images: responsive sizes (`srcset`/`next/image`), modern formats (AVIF/WebP), lazy-loaded below the fold, explicit `width`/`height`, the LCP image `priority`/`fetchpriority="high"` and not lazy.
- [ ] Fonts: self-hosted or `next/font`, subset, `font-display: swap`, at most 2 families and the weights used; preload only the critical one.
- [ ] CSS: unused styles purged (Tailwind content config), no large CSS-in-JS runtime on critical paths, critical CSS inline for landing pages.
- [ ] Static assets are fingerprinted and served with `Cache-Control: public, max-age=31536000, immutable` from a CDN.
- [ ] Compression (Brotli/gzip) on HTML, JS, CSS, JSON, SVG.

## 7. Progressive Web App (PWA)
- [ ] `manifest.webmanifest`: `name`, `short_name`, `start_url`, `scope`, `display`, `theme_color`, `background_color`, and icons including 192 px, 512 px and a `maskable` icon. Lighthouse PWA/installability checks pass.
- [ ] Service worker served from the root scope over HTTPS, generated or managed by a maintained tool (Workbox, Serwist, `vite-plugin-pwa`) rather than written by hand.
- [ ] **A caching strategy for each kind of request:**
  | Request | Strategy |
  |---|---|
  | Hashed static assets (JS, CSS, fonts) | Precache or cache-first, versioned |
  | App shell / HTML | Network-first with an offline fallback page, or stale-while-revalidate |
  | Public API data that can be a little stale | Stale-while-revalidate with a max age and max entries |
  | Private / per-user API data, auth endpoints, mutations | **Network-only.** Never cache them in a shared cache, never serve another user's response. |
  | Images | Cache-first with expiration and a max entry count |
- [ ] Caches are bounded (max entries / max age) and old caches are deleted on `activate`.
- [ ] **Update flow:** a new deploy is detected, the user is told ("new version, reload") or it updates on the next navigation; `skipWaiting` is never used in a way that mixes old HTML with new JS chunks. Stale chunk errors (`ChunkLoadError`) trigger a reload.
- [ ] On logout, per-user caches and IndexedDB data are cleared.
- [ ] Offline behaviour is designed: what works offline, what shows a clear "you're offline" state, and how queued writes sync (Background Sync or a retry queue with idempotency keys) without duplicating them.
- [ ] Push notifications (if used): permission asked after a user action, not on load; VAPID keys server-side only.
- [ ] Tested: DevTools → Application (manifest, service worker, cache storage), offline mode, "Update on reload" off, and an install on a real phone.

## 8. Mobile (React Native / Expo / Flutter)
- [ ] Hermes enabled (RN); release builds profiled, not debug builds.
- [ ] Lists use `FlashList` / `FlatList` with `keyExtractor`, stable `renderItem`, `getItemLayout` where sizes are fixed; never `ScrollView` + `map` for long lists.
- [ ] JS thread stays free during animations and gestures: Reanimated worklets, native driver, no heavy work in `onScroll`.
- [ ] Startup: lazy-load screens, defer non-critical SDK initialisation, keep the splash screen until the first real screen is ready, and keep the initial bundle small.
- [ ] Images cached and sized (`expo-image`); no full-resolution photos rendered as thumbnails.
- [ ] Network: same rules as section 3; plus offline cache (TanStack Query persister / MMKV), retry on reconnect, and requests cancelled when screens unmount.
- [ ] Flutter: `const` widgets, `ListView.builder`, no work in `build()`, DevTools for jank.

## 9. SEO, sharing and accessibility (public web pages)
- [ ] Each public page has a unique `<title>`, `meta description`, canonical URL, Open Graph / Twitter card tags and a social image.
- [ ] `robots.txt` and `sitemap.xml` exist; private/app routes are `noindex` and not in the sitemap.
- [ ] Content that should be indexed is in the server HTML (SSR/static), not only rendered client-side after fetch.
- [ ] Semantic headings (one `h1`, ordered levels), `lang` on `<html>`, descriptive link text.
- [ ] Accessibility checked by a tool, not only by eye: Lighthouse accessibility ≥ 90 and no serious/critical `axe` violations on key pages (`@axe-core/playwright` in e2e); keyboard-only walk-through of the main flow (`TESTING.md` frontend checklist).
- [ ] Respects `prefers-reduced-motion` and `prefers-color-scheme` where the design uses motion or themes; text zoom to 200% doesn't break layout.

## 10. User experience
- [ ] **Feedback within 100 ms** for every action (pressed state, spinner, optimistic update); anything over 1 s shows progress.
- [ ] **Optimistic updates** for low-risk actions (toggles, reorder, delete with undo) with rollback and a message on failure; money-moving actions confirm the server result.
- [ ] **Errors** say what happened and what to do next, keep the user's input, and offer retry; no raw error codes or stack traces.
- [ ] **Destructive actions** ask for confirmation or offer undo; the confirm button names the action ("Delete card").
- [ ] **Forms:** labels (not only placeholders), correct `type`/`inputMode`/`autocomplete`, inline validation that matches the server's rules, server errors mapped to fields, focus moved to the first error, submit disabled while pending.
- [ ] **Empty states** explain what goes here and offer the first action.
- [ ] **Mobile:** tap targets ≥ 44 × 44 px, safe areas, no hover-only actions, inputs ≥ 16 px font (no iOS zoom), works at 360 px width.
- [ ] **Stability:** no layout shift when data loads (skeletons with fixed size), scroll position kept on refetch, no flicker between loading and data.
- [ ] **Session expiry** doesn't lose work: the user is told and returned to where they were.

## 11. Review checklist (per frontend file)
For each page, component, hook and API-client file:
- [ ] What data does it need, where does it come from, and how many requests does it take? Any sequential awaits or nested fetch-on-render?
- [ ] Is server state in the client cache with the right keys and invalidation?
- [ ] What re-renders it, and how often? Any expensive work during render?
- [ ] Loading / empty / error states; inputs validated and errors shown; double submit prevented.
- [ ] Anything secret, private or large shipped to the client?
- [ ] Accessible (labels, keyboard, focus, contrast) per `CODE_QUALITY.md`.
