import { createRoot } from "react-dom/client";
import App from "./App";
// Inter is self-hosted (bundled, cached with the app's assets) instead of loaded from
// Google Fonts, so no third-party origin delays the first text (audit finding F-018).
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./index.css";

// The service worker is retired (it served stale bundles). Remove any copy an
// earlier version installed. Lives here, not inline in index.html, so the CSP
// can forbid inline scripts.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) registration.unregister();
  });
}

createRoot(document.getElementById("root")!).render(<App />);
