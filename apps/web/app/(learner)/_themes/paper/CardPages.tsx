'use client';

import { useState, type JSX, type ReactNode } from 'react';
import styles from './card-pages.module.css';

/** Two rows of two, at every width: a page never changes with the size of the window. */
export const CARDS_ON_A_PAGE = 4;

interface ArrowProps {
  label: string;
  path: string;
  isOff: boolean;
  onPress: () => void;
}

// It stays in the tab order at the end of the pages, so the focus is not lost there.
function Arrow({ label, path, isOff, onPress }: ArrowProps): JSX.Element {
  return (
    <button
      type="button"
      className={styles.arrow}
      aria-label={label}
      aria-disabled={isOff}
      onClick={isOff ? undefined : onPress}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  );
}

interface TurnProps {
  label: string;
  page: number;
  pages: number;
  onTurn: (page: number) => void;
}

function Turn({ label, page, pages, onTurn }: TurnProps): JSX.Element {
  return (
    <div className={styles.turn} role="group" aria-label={`Pages of ${label.toLowerCase()}`}>
      <Arrow
        label="Previous"
        path="m14.5 6-6 6 6 6"
        isOff={page === 0}
        onPress={() => onTurn(page - 1)}
      />
      <p role="status">{`${page + 1} of ${pages}`}</p>
      <Arrow
        label="Next"
        path="m9.5 6 6 6-6 6"
        isOff={page === pages - 1}
        onPress={() => onTurn(page + 1)}
      />
    </div>
  );
}

interface CardPagesProps {
  label: string;
  /** Each a list item. */
  cards: ReactNode[];
  /** The card, from 0, whose page is open at first. */
  start?: number;
}

/** Four cards at a time. More than that turn over like pages. */
export function CardPages({ label, cards, start = 0 }: CardPagesProps): JSX.Element {
  const [turned, setTurned] = useState(Math.floor(start / CARDS_ON_A_PAGE));
  const pages = Math.max(1, Math.ceil(cards.length / CARDS_ON_A_PAGE));
  // A list that got shorter since must not leave an empty page.
  const page = Math.min(turned, pages - 1);
  const from = page * CARDS_ON_A_PAGE;
  return (
    <div className={styles.pages}>
      <ul className={styles.list} aria-label={label}>
        {cards.slice(from, from + CARDS_ON_A_PAGE)}
      </ul>
      {pages === 1 ? null : <Turn {...{ label, page, pages }} onTurn={setTurned} />}
    </div>
  );
}
