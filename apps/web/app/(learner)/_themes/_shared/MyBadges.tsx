'use client';

import type { JSX } from 'react';
import { BadgePicture } from '../../../_badges/BadgePicture';
import { givenOn, MINE } from '../../../_badges/copy';
import type { OwnBadges } from '../../../_badges/my-badges';
import { useLook } from './look';

/** The badges the person has, each with what it is for. */
export function MyBadges({ items, colors }: OwnBadges): JSX.Element {
  const { myLms: styles, connectors, ui } = useLook();
  return (
    <section className={styles.panel} aria-label={MINE}>
      <div className={styles.head}>
        <h2>{MINE}</h2>
      </div>
      <ul className={connectors.list}>
        {items.map(({ id, name, about, shape, givenAt }) => (
          <li key={id} className={connectors.row}>
            <BadgePicture shape={shape} colors={colors} size={40} />
            <span className={ui.text}>
              <b>{name}</b>
              <span>{about}</span>
              <span>{givenOn(givenAt)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
