'use client';

import type { IconProps } from '@open-lms/maker-ui';
import { createContext, useContext, type ComponentType, type JSX } from 'react';
import type { CourseTotals } from '../../_learning/model';

type Css = Readonly<Record<string, string>>;

/** What makes the shared parts look like one theme: its style sheets, and what it words its own way. */
export interface Look {
  ui: Css;
  shell: Css;
  accountMenu: Css;
  person: Css;
  coachTalk: Css;
  emptyCard: Css;
  courses: Css;
  analytics: Css;
  settings: Css;
  mcp: Css;
  myLms: Css;
  loading: Css;
  /** The first row of the account menu: the page that the main menu leaves out. */
  accountLink: { href: string; label: string; Icon: ComponentType<IconProps> };
  /** The heading of the page with the person's progress. */
  progressTitle: string;
  /** Bars for each month and course; without them a line for the months. */
  hasBars: boolean;
  /** Draws what the person's courses add up to. Left out: the shared one. */
  CourseFigures?: ComponentType<{ courses: CourseTotals }>;
  /** The class names of the list of connectors. */
  connectors: Readonly<Record<'list' | 'row' | 'none', string | undefined>>;
}

const LookContext = createContext<Look | null>(null);

export function useLook(): Look {
  const look = useContext(LookContext);
  if (look === null) {
    throw new Error('a shared part was drawn without the look of a theme');
  }
  return look;
}

/** A shared part as one theme draws it. */
export function withLook<P extends object>(look: Look, Part: ComponentType<P>): ComponentType<P> {
  return function InLook(props: P): JSX.Element {
    return (
      <LookContext value={look}>
        <Part {...props} />
      </LookContext>
    );
  };
}
