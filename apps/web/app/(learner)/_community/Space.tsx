'use client';

import type { CommunityPostRow, CommunityPosts, CommunityReport } from '@open-lms/contracts';
import { Button, SearchField } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { ShellLink } from '../../admin/_ui/parts';
import { LocalDate } from '../_courses/LocalDate';
import { LEARNER_HOME, postPath } from '../_ui/routes';
import styles from './community.module.css';
import { NewPost } from './NewPost';
import { Page } from './Page';
import { type Asked, spacePath } from './place';
import { Reports } from './Reports';
import { nameOf, repliesText, TITLE } from './words';

const LONGEST = 100;
const TYPING_MS = 400;
const NEW = 'New post';

function Row({ post }: { post: CommunityPostRow }): JSX.Element {
  const { id, title, author, activeAt, replies, pinned, closed } = post;
  return (
    <li>
      <ShellLink className={styles.row} href={postPath(id)}>
        <strong>{title}</strong>
        <span className={styles.facts}>
          <span>{nameOf(author)}</span>
          <LocalDate iso={activeAt} short />
          <span>{repliesText(replies)}</span>
          {pinned ? <span>Pinned</span> : null}
          {closed ? <span>Closed</span> : null}
        </span>
      </ShellLink>
    </li>
  );
}

const Rows = ({ posts }: { posts: readonly CommunityPostRow[] }): JSX.Element => (
  <ul className={styles.rows}>
    {posts.map((post) => (
      <Row key={post.id} post={post} />
    ))}
  </ul>
);

function Empty({ asked }: { asked: Asked }): JSX.Element {
  return (
    <p className={styles.soft} role="status">
      {asked.search === undefined
        ? 'Nothing here yet. Ask a question or share something useful.'
        : 'No post has these words. Try fewer or other words.'}
    </p>
  );
}

/** Older posts are a page with an address of its own, so Back leads to where one was. */
const Paging = ({ asked, next }: { asked: Asked; next: string | null }): JSX.Element | null =>
  next === null && asked.cursor === undefined ? null : (
    <nav className={styles.paging} aria-label="Pages">
      {asked.cursor === undefined ? null : (
        <ShellLink className={styles.link} href={spacePath({ search: asked.search })}>
          Newest posts
        </ShellLink>
      )}
      {next === null ? null : (
        <ShellLink className={styles.link} href={spacePath({ search: asked.search, cursor: next })}>
          Older posts
        </ShellLink>
      )}
    </nav>
  );

interface SpaceProps {
  asked: Asked;
  page: CommunityPosts;
  /** Only for somebody who runs the space. */
  reports: readonly CommunityReport[];
}

/** The posts of one space, with what was reported above them for whoever runs it. */
export function Space({ asked, page, reports }: SpaceProps): JSX.Element {
  const router = useRouter();
  const [writes, setWrites] = useState(false);
  const { pinned, items, nextCursor } = page;
  const find = (text: string) =>
    router.replace(spacePath({ search: text.trim() }), { scroll: false });
  const write = writes ? null : (
    <Button size="md" onClick={() => setWrites(true)}>
      {NEW}
    </Button>
  );
  return (
    <Page title={TITLE} back={{ href: LEARNER_HOME, label: 'Back to Home' }} actions={write}>
      {writes ? <NewPost onClose={() => setWrites(false)} /> : null}
      <Reports reports={reports} />
      <SearchField
        aria-label="Search posts"
        placeholder="Search posts"
        size="md"
        defaultValue={asked.search ?? ''}
        maxLength={LONGEST}
        debounceMs={TYPING_MS}
        onChange={find}
      />
      {pinned.length > 0 ? <Rows posts={pinned} /> : null}
      {items.length > 0 ? <Rows posts={items} /> : null}
      {pinned.length + items.length === 0 ? <Empty asked={asked} /> : null}
      <Paging asked={asked} next={nextCursor} />
    </Page>
  );
}
