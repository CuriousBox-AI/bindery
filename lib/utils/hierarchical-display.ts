/**
 * Hierarchical index prefixes (e.g. "1.2 Contracts") are always available in
 * a self-hosted install; they only appear once indexes have been calculated.
 */
export function useDataroomIndexDisplayEnabled(): boolean {
  return true;
}

export function useHierarchicalDisplayName(
  name: string,
  hierarchicalIndex?: string | null,
): string {
  const enabled = useDataroomIndexDisplayEnabled();

  if (enabled && hierarchicalIndex) {
    return `${hierarchicalIndex} ${name}`;
  }

  return name;
}

export function getHierarchicalDisplayName(
  name: string,
  hierarchicalIndex?: string | null,
  isFeatureEnabled: boolean = false,
): string {
  if (isFeatureEnabled && hierarchicalIndex) {
    return `${hierarchicalIndex} ${name}`;
  }

  return name;
}

export const HIERARCHICAL_DISPLAY_STYLE = {
  fontVariantNumeric: "tabular-nums" as const,
};
