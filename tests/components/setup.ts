// Shared setup for component tests (jsdom). Radix UI calls a few browser APIs
// that jsdom does not implement; stub them so menus and selects can open.
import { afterAll, afterEach, beforeAll } from "vitest";
import { cleanup } from "@testing-library/react";
import { setupServer } from "msw/node";

export const server = setupServer();

export function setupComponentTests() {
  beforeAll(() => {
    server.listen({ onUnhandledRequest: "error" });
    const proto = window.HTMLElement.prototype as any;
    proto.hasPointerCapture ??= () => false;
    proto.setPointerCapture ??= () => {};
    proto.releasePointerCapture ??= () => {};
    proto.scrollIntoView ??= () => {};
    (window as any).ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  afterEach(() => {
    cleanup();
    server.resetHandlers();
  });
  afterAll(() => server.close());
}
