'use client';

import type { JSX } from 'react';
import { BadgePicture } from '../../../_badges/BadgePicture';
import { badgePictureAddress } from '../../../_badges/picture-address';
import { givenOn, MINE } from '../../../_badges/copy';
import type { OwnBadges } from '../../../_badges/my-badges';
import { PAGE_COPY } from './badge-page-copy';
import { BadgePage } from './BadgePage';
import { useLook } from './look';
import styles from './badge-page.module.css';

/** The badges the person has, each with what it is for, and whether anyone may see it. */
export function MyBadges({ items, colors }: OwnBadges): JSX.Element {
  const { myLms: card, connectors, ui } = useLook();
  // An API from before public pages says nothing of them.
  const canShare = items.some(({ pageKey }) => pageKey !== undefined);
  return (
    <section className={card.panel} aria-label={MINE}>
      <div className={card.head}>
        <h2>{MINE}</h2>
      </div>
      {canShare ? <p className={styles.about}>{PAGE_COPY.anyone}</p> : null}
      <ul className={connectors.list}>
        {items.map(({ id, name, about, shape, givenAt, pageKey, picture }) => (
          <li key={id} className={connectors.row}>
            <BadgePicture {...{ shape, colors }} picture={badgePictureAddress(picture)} size={40} />
            <span className={ui.text}>
              <b>{name}</b>
              <span>{about}</span>
              <span>{givenOn(givenAt)}</span>
              {pageKey === undefined ? null : <BadgePage {...{ id, name }} first={pageKey} />}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
