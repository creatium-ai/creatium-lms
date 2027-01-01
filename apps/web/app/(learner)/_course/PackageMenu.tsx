'use client';

import { Fragment, useState, type JSX } from 'react';
import type { MenuPage } from '../_player/package-launch';
import { PAGES } from './package-copy';
import { Beside, Heading, MenuList, Page, Pages } from './PackageMenu.styles';
import { useWords } from './words';

// Deeper than this, the names would have no room left.
const DEEPEST = 5;

interface PackageMenuProps {
  pages: readonly MenuPage[];
  /** Which line is open. */
  at: number;
  open: (at: number) => void;
}

/** The pages of a content package, in its own order. */
function PackageMenu({ pages, at, open }: PackageMenuProps): JSX.Element {
  const say = useWords();
  return (
    <Pages aria-label={say(PAGES)}>
      <MenuList>
        {pages.map(({ title, level, url }, line) => {
          const depth = Math.min(level, DEEPEST) - 1;
          return (
            // The menu of an open package never changes.
            <li key={`${line}-${title}`}>
              {url === null ? (
                <Heading data-depth={depth}>{title}</Heading>
              ) : (
                <Page
                  type="button"
                  data-depth={depth}
                  aria-current={line === at ? 'page' : undefined}
                  onClick={() => open(line)}
                >
                  {title}
                </Page>
              )}
            </li>
          );
        })}
      </MenuList>
    </Pages>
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
  return (
    <Beside>
      <PackageMenu pages={pages} at={at} open={open} />
      {/* A new frame each time: Back then leaves the lesson, and a page can be opened again after
          a link in it led to another. */}
      <Fragment key={turn}>{children(pages[at]?.url ?? '')}</Fragment>
    </Beside>
  );
}
