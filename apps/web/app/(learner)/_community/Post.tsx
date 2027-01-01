'use client';

import type { CommunityPost } from '@open-lms/contracts';
import type { JSX } from 'react';
import { ShellLink } from '../../admin/_ui/parts';
import { postPath } from '../_ui/routes';
import { reply } from './actions';
import styles from './community.module.css';
import { Page } from './Page';
import { spacePath } from './place';
import { useChange } from './useChange';
import { useWriting } from './useWriting';
import { DISCUSSION, repliesText, TITLE, WHY } from './words';
import { WriteForm } from './WriteForm';
import { Written } from './Written';

const NOTHING = { title: '', text: '' };
const TEXT = { label: 'Your reply', placeholder: 'Write a reply' };

function Reply({ postId, hasMore }: { postId: string; hasMore: boolean }): JSX.Element {
  const writing = useWriting(NOTHING, false);
  const { busy, error, said, run } = useChange();
  const submit = async () => {
    const body = { id: writing.idOf(), ...writing.sent };
    const done = hasMore ? 'Your reply is on the last page.' : 'Your reply was added.';
    if (await run(() => reply(postId, body), { done })) {
      writing.clear();
    }
  };
  return (
    <>
      <p role="status" className={styles.soft}>
        {said}
      </p>
      <WriteForm
        writing={writing}
        text={TEXT}
        hasTitle={false}
        button="Reply"
        busy={busy}
        error={error}
        onSubmit={() => void submit()}
      />
    </>
  );
}

interface PostProps {
  post: CommunityPost;
  /** The page of replies is not the first one. */
  isLater: boolean;
}

const Paging = ({ post: { id, nextCursor }, isLater }: PostProps): JSX.Element | null =>
  nextCursor === null && !isLater ? null : (
    <nav className={styles.paging} aria-label="Pages of replies">
      {isLater ? (
        <ShellLink className={styles.link} href={postPath(id)}>
          First replies
        </ShellLink>
      ) : null}
      {nextCursor === null ? null : (
        <ShellLink className={styles.link} href={postPath(id, nextCursor)}>
          Later replies
        </ShellLink>
      )}
    </nav>
  );

/** One post with its replies under it, and a box to write one. */
export function Post(props: PostProps): JSX.Element {
  const { post } = props;
  const { id, title, pinned, closed, moderates, items, replies, nextCursor, course } = post;
  const space = spacePath({ courseId: course?.id });
  const label = `Back to ${course ? DISCUSSION : TITLE}`;
  return (
    <Page title={title} back={{ href: space, label }}>
      <Written item={{ ...post, post: { title, pinned, closed } }} {...{ moderates, space }} />
      <h2>{repliesText(replies)}</h2>
      {items.length > 0 ? (
        <ol className={styles.rows}>
          {items.map((item) => (
            <li key={item.id}>
              <Written item={item} {...{ moderates, space }} />
            </li>
          ))}
        </ol>
      ) : null}
      <Paging {...props} />
      {closed ? (
        <p className={styles.soft}>{WHY.closed}</p>
      ) : (
        <Reply postId={id} hasMore={nextCursor !== null} />
      )}
    </Page>
  );
}
