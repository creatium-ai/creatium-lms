'use client';

import { ChevronLeftIcon, ChevronRightIcon, PageHeader, SegmentedTabs } from '@open-lms/maker-ui';
import { Suspense, use, type JSX, type ReactNode } from 'react';
import { SETTINGS_TABS, tabsWith, type SettingsTabKey } from '../_menu/settings-tabs';
import { Fact, ShellLink } from './parts';
import * as S from './settings-styles';
import { useShellMenu } from './shell-menu';
import type { ShellEntry } from './shell-model';

export { SettingsStack } from './settings-styles';

const SETTINGS_KEY = 'settings';
const SETTINGS_LABEL = 'Settings';

const useSettingsPages = (): readonly ShellEntry[] =>
  useShellMenu().find((entry) => entry.key === SETTINGS_KEY)?.pages ?? [];

/** The top of Settings on each of its tabs. */
export function SettingsTop({ current }: { current: SettingsTabKey }): JSX.Element {
  const tabs = tabsWith(useSettingsPages());
  return (
    <PageHeader
      title={SETTINGS_LABEL}
      tabs={
        tabs.length < 2 ? null : (
          <SegmentedTabs
            aria-label={SETTINGS_LABEL}
            items={tabs.map(({ key, label, path }) => ({ value: key, label, href: path }))}
            linkComponent={ShellLink}
            value={current}
          />
        )
      }
    />
  );
}

/** The tab that lists a page, or none for a person whose Settings are only that page. */
function useWayBack(key: string): JSX.Element | null {
  const pages = useSettingsPages();
  const page = pages.find((candidate) => candidate.key === key);
  const tab = SETTINGS_TABS.find((candidate) => candidate.key === page?.tab);
  return tab && pages.length > 1 ? (
    <S.Back href={tab.path}>
      <ChevronLeftIcon size={18} />
      {tab.label}
    </S.Back>
  ) : null;
}

export interface SettingsPageTopProps {
  entry: Pick<ShellEntry, 'key' | 'label'>;
  /** What the page promises about safety, privacy or cost. Phones show it too. */
  fact?: string;
  actions?: ReactNode;
}

/** The top of a page opened from Settings: the way back, its name, and what can be done there. */
export function SettingsPageTop({ entry, fact, actions }: SettingsPageTopProps): JSX.Element {
  return (
    <PageHeader
      breadcrumbs={useWayBack(entry.key)}
      title={entry.label}
      description={fact ? <Fact>{fact}</Fact> : undefined}
      actions={actions}
    />
  );
}

/** How each page's setting stands, by the page's key. Null when that could not be read. */
export type RowStates = Readonly<Partial<Record<string, Promise<string | null>>>>;

const Value = ({ state }: { state: Promise<string | null> }): JSX.Element | null => {
  const value = use(state);
  return value === null ? null : <S.RowValue>{value}</S.RowValue>;
};

function useTabPages(tab: SettingsTabKey, desktopApp?: boolean) {
  const pages = useSettingsPages().filter((page) => page.tab === tab);
  if (desktopApp) {
    pages.push({
      key: 'desktop',
      label: 'Desktop app',
      path: '/admin/settings/general/desktop',
      icon: 'openOut',
      summary: 'Download for Windows or Mac.',
    });
  }
  return pages;
}

/** The email server and background jobs share the same installation check. */
function ServerRow({ access, children }: { access: Promise<boolean>; children: ReactNode }) {
  return use(access) ? children : null;
}

interface SettingsRowsProps {
  tab: SettingsTabKey;
  states: RowStates;
  desktopApp?: boolean;
  serverAccess?: Promise<boolean>;
}

/** The pages of one tab, each a row that says how it stands and opens it. */
export function SettingsRows({ tab, states, desktopApp, serverAccess }: SettingsRowsProps) {
  const pages = useTabPages(tab, desktopApp);
  return (
    <S.Rows component="ul">
      {pages.map(({ key, label, rowLabel, path }) => {
        const state = states[key];
        const row = (
          <li key={key}>
            <S.RowLink href={path}>
              <S.RowWords>
                <S.RowName>{rowLabel ?? label}</S.RowName>
                {state ? (
                  <Suspense fallback={<S.RowWait />}>
                    <Value state={state} />
                  </Suspense>
                ) : null}
              </S.RowWords>
              <S.RowArrow>
                <ChevronRightIcon size={20} />
              </S.RowArrow>
            </S.RowLink>
          </li>
        );
        return key === 'jobs' && serverAccess ? (
          <Suspense key={key} fallback={null}>
            <ServerRow access={serverAccess}>{row}</ServerRow>
          </Suspense>
        ) : (
          row
        );
      })}
    </S.Rows>
  );
}
