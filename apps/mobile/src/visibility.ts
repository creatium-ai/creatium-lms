/** Keep a covered page mounted, outside both screen readers' focus order. */
export function visibility(covered = false) {
  return {
    accessibilityElementsHidden: covered,
    importantForAccessibility: covered ? 'no-hide-descendants' : 'auto',
  } as const;
}
