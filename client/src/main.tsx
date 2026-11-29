import { createRoot } from "react-dom/client";
import App from "./App";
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
