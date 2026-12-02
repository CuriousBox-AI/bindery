import { AnalyticsEvents } from "@/lib/types";

/**
 * Product analytics hooks. Bindery ships without third-party telemetry, so
 * these are intentionally no-ops; wire them to your own system if desired.
 */
export function useAnalytics() {
  const capture = (_event: string, _properties?: Record<string, unknown>) => {};
  const identify = (
    _distinctId?: string,
    _properties?: Record<string, unknown>,
  ) => {};
  return { capture, identify };
}

export const identifyUser = async (_userId: string) => {};
export const trackAnalytics = async (_args: AnalyticsEvents) => {};
