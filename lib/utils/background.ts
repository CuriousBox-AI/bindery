/**
 * Run a promise without awaiting it. The self-hosted Node server stays alive
 * between requests, so background work completes after the response is sent.
 * Errors are logged instead of surfacing as unhandled rejections.
 */
export function waitUntil(promise: Promise<unknown>): void {
  promise.catch((error) => {
    console.error("Background task failed:", error);
  });
}
