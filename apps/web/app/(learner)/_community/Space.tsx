'use client';

import type { CommunityPostRow, CommunityPosts, CommunityReport } from '@open-lms/contracts';
import { Avatar, Button, SearchField } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { coursePath as managedPath } from '../../admin/(shell)/courses/_course/model';
import { ShellLink } from '../../admin/_ui/parts';
import { LocalDate } from '../_courses/LocalDate';
import { coursePath, postPath } from '../_ui/routes';
import styles from './community.module.css';
import { Empty } from './Empty';
import { NewPost } from './NewPost';
import { Page } from './Page';
import { type Asked, spacePath } from './place';
import { Reports } from './Reports';
import { DISCUSSION, nameOf, repliesText, TITLE } from './words';

const LONGEST = 100;
const TYPING_MS = 400;
const NEW = 'New post';

function Row({ post }: { post: CommunityPostRow }): JSX.Element {
  const { id, title, author, activeAt, replies, pinned, closed } = post;
  return (
    <li>
      <ShellLink className={styles.row} href={postPath(id)}>
        <Avatar name={nameOf(author)} />
        <span className={styles.words}>
          <strong>{title}</strong>
          <span className={styles.facts}>
            <span>{nameOf(author)}</span>
            <LocalDate iso={activeAt} short />
            <span>{repliesText(replies)}</span>
            {pinned ? <span>Pinned</span> : null}
            {closed ? <span>Closed</span> : null}
          </span>
        </span>
      </ShellLink>
    </li>
  );
}

/** The pinned ones first, in the same card. */
const Rows = ({ posts }: { posts: readonly CommunityPostRow[] }): JSX.Element => (
  <div className={styles.card}>
    <ul className={styles.rows}>
      {posts.map((post) => (
        <Row key={post.id} post={post} />
      ))}
    </ul>
  </div>
);

/** Older posts are a page with an address of its own, so Back leads to where one was. */
const Paging = ({ asked, next }: { asked: Asked; next: string | null }): JSX.Element | null =>
  next === null && asked.cursor === undefined ? null : (
    <nav className={styles.paging} aria-label="Pages">
      {asked.cursor === undefined ? null : (
        <ShellLink className={styles.link} href={spacePath({ ...asked, cursor: undefined })}>
          Newest posts
        </ShellLink>
      )}
      {next === null ? null : (
        <ShellLink className={styles.link} href={spacePath({ ...asked, cursor: next })}>
          Older posts
        </ShellLink>
      )}
    </nav>
  );

/** Community itself is in the menu. Whoever runs a course may not be in it, so for them it is the page where they change it. */
function backOf({ course, moderates }: CommunityPosts) {
  if (course === undefined) {
    return undefined;
  }
  const href = moderates ? managedPath(course.id) : coursePath(course.id);
  return { href, label: 'Back to the course' };
}

const Search = ({ text = '', onFind }: { text?: string; onFind: (text: string) => void }) => (
  <SearchField
    aria-label="Search posts"
    placeholder="Search posts"
    size="md"
    defaultValue={text}
    maxLength={LONGEST}
    debounceMs={TYPING_MS}
    onChange={onFind}
  />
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
  const { course, pinned, items, nextCursor } = page;
  const { courseId } = asked;
  const find = (text: string) =>
    router.replace(spacePath({ courseId, search: text.trim() }), { scroll: false });
  const posts = [...pinned, ...items];
  const isSearch = asked.search !== undefined;
  const write = writes ? null : (
    <Button size="md" onClick={() => setWrites(true)}>
      {NEW}
    </Button>
  );
  return (
    <Page
      title={course ? DISCUSSION : TITLE}
      note={course?.title}
      back={backOf(page)}
      actions={write}
    >
      {writes ? (
        <div className={styles.card}>
          <NewPost courseId={courseId} onClose={() => setWrites(false)} />
        </div>
      ) : null}
      <Reports reports={reports} />
      {posts.length > 0 || isSearch ? <Search text={asked.search} onFind={find} /> : null}
      {posts.length > 0 ? <Rows posts={posts} /> : <Empty isSearch={isSearch} />}
      <Paging asked={asked} next={nextCursor} />
    </Page>
  );
}
