'use client';

import { EmptyCard } from '../_themes/_shared/EmptyCard';
import styles from './community.module.css';
import { inLook } from './in-look';

/** In place of the posts while there are none. */
export const Empty = inLook(({ isSearch }: { isSearch: boolean }) => (
  <div className={styles.empty} role="status">
    <EmptyCard icon="community" title={isSearch ? 'No post has these words' : 'Nothing here yet'} />
  </div>
));
