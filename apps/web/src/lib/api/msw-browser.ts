import { createMockHandlers } from "@signbridge/api-sdk/mock";

let startPromise: Promise<void> | null = null;

export async function ensureMockWorkerStarted(baseUrl: string): Promise<void> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  if (!startPromise) {
    startPromise = (async () => {
      const { setupWorker } = await import("msw/browser");
      const worker = setupWorker(...createMockHandlers(baseUrl));
      await worker.start({
        onUnhandledRequest: "bypass",
        quiet: true,
      });
    })();
  }
  return startPromise;
}

