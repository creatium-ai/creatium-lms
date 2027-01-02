'use client';

import { Line, LoadingPage, Shape, Times } from '../_themes/_shared/pieces';
import styles from './community.module.css';
import { inLook } from './in-look';
import { Page } from './Page';

const ROWS = 4;

/** The title and a card of rows, as the posts and the replies have it. */
const Shapes = inLook(({ back }: { back?: 'loading' }) => (
  <LoadingPage>
    <Page title={<Line width="190px" />} back={back}>
      <div className={styles.card}>
        <ul className={styles.rows}>
          <Times count={ROWS}>
            <li>
              <div className={styles.row}>
                <Shape className={styles.face} />
                <span className={styles.words}>
                  <Line width="60%" />
                  <span className={styles.facts}>
                    <Line width="120px" />
                  </span>
                </span>
              </div>
            </li>
          </Times>
        </ul>
      </div>
    </Page>
  </LoadingPage>
));

export const Loading = () => <Shapes />;

/** Of a page with a way back: a post, or the discussion of a course. */
export const LoadingInside = () => <Shapes back="loading" />;
