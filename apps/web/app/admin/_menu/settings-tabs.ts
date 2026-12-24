export type SettingsTabKey = 'company' | 'sign-in' | 'ai' | 'connections';

export interface SettingsTab {
  key: SettingsTabKey;
  label: string;
  path: string;
}

export const SETTINGS_PATH = '/admin/settings';

/**
 * The tabs of Settings. "AI provider" already lives at /admin/settings/ai, so a tab that only
 * lists pages is named after the `?`. Sign-in is one screen, so its tab is that page.
 */
export const SETTINGS_TABS: readonly SettingsTab[] = [
  { key: 'company', label: 'Company', path: SETTINGS_PATH },
  { key: 'sign-in', label: 'Sign-in', path: `${SETTINGS_PATH}/sign-in` },
  { key: 'ai', label: 'AI', path: `${SETTINGS_PATH}?tab=ai` },
  { key: 'connections', label: 'Connections', path: `${SETTINGS_PATH}?tab=connections` },
];

/** The tabs that list at least one of these pages. */
export const tabsWith = (pages: readonly { tab?: SettingsTabKey }[]): SettingsTab[] =>
  SETTINGS_TABS.filter(({ key }) => pages.some(({ tab }) => tab === key));
