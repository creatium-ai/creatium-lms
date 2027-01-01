'use client';

import { Fragment, useState, type JSX } from 'react';
import type { MenuPage } from '../_player/package-launch';
import { Lines, Panel, PanelTitle } from './CourseView.styles';
import { Focused } from './Focused';
import { IN_NEW_TAB, PAGES, STARTS_IN_TAB } from './package-copy';
import { OpenLink } from './Package.styles';
import { Beside, Heading, MenuList, Page, Pages, TabPage } from './PackageMenu.styles';
import { useWords } from './words';

// Deeper than this, the names would have no room left.
const DEEPEST = 5;

interface PackageMenuProps {
  pages: readonly MenuPage[];
  /** Which line is open. */
  at: number;
  open: (at: number) => void;
}

interface LineProps extends Omit<PackageMenuProps, 'pages' | 'at'> {
  page: MenuPage;
  line: number;
  isOpen: boolean;
}

function Line({ page: { title, level, url, newTab }, line, isOpen, open }: LineProps): JSX.Element {
  const shared = {
    'data-depth': Math.min(level, DEEPEST) - 1,
    'aria-current': isOpen ? ('page' as const) : undefined,
  };
  if (url === null) {
    return <Heading data-depth={shared['data-depth']}>{title}</Heading>;
  }
  return newTab ? (
    <TabPage {...shared} href={url} target="_blank" rel="noopener noreferrer">
      <span>{title}</span> <small>{IN_NEW_TAB}</small>
    </TabPage>
  ) : (
    <Page {...shared} type="button" onClick={() => open(line)}>
      {title}
    </Page>
  );
}

/** The pages of a content package, in its own order. */
function PackageMenu({ pages, at, open }: PackageMenuProps): JSX.Element {
  const say = useWords();
  return (
    <Pages aria-label={say(PAGES)}>
      <MenuList>
        {pages.map((page, line) => (
          // The menu of an open package never changes.
          <li key={`${line}-${page.title}`}>
            <Line page={page} line={line} isOpen={line === at} open={open} />
          </li>
        ))}
      </MenuList>
    </Pages>
  );
}

/** In the place of the frame, when the first page cannot be in one. */
function StartsInTab({ title, url }: Pick<MenuPage, 'title' | 'url'>): JSX.Element {
  return (
    <Focused>
      <Panel>
        <PanelTitle>{STARTS_IN_TAB}</PanelTitle>
        <Lines>
          <p>Come back here when you have read it. The other pages are in the menu.</p>
        </Lines>
        <OpenLink href={url ?? undefined} target="_blank" rel="noopener noreferrer">
          Open {title}
        </OpenLink>
      </Panel>
    </Focused>
  );
}

interface WithMenuProps {
  pages: readonly MenuPage[];
  /** Draws the page at this address. */
  children: (url: string) => JSX.Element;
}

/** A content package: its menu, and the page that was chosen in it. The first one to begin with. */
export function WithMenu({ pages, children }: WithMenuProps): JSX.Element {
  const [{ at, turn }, setOpen] = useState(() => ({
    at: pages.findIndex(({ url }) => url !== null),
    turn: 0,
  }));
  const open = (line: number): void => setOpen((was) => ({ at: line, turn: was.turn + 1 }));
  const page = pages[at];
  return (
    <Beside>
      <PackageMenu pages={pages} at={at} open={open} />
      {/* A new frame each time: Back then leaves the lesson, and a page can be opened again after
          a link in it led to another. */}
      <Fragment key={turn}>
        {page?.newTab ? <StartsInTab {...page} /> : children(page?.url ?? '')}
      </Fragment>
    </Beside>
  );
}
