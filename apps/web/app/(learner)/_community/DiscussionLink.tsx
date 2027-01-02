import type { JSX } from 'react';
import type { Me } from '../../_api/me';
import { communityPosts } from '../../_api/community';
import { ShellLink } from '../../admin/_ui/parts';
import { discussionPath } from '../_ui/routes';
import styles from './community.module.css';

/** The way from a course to its own posts. Nothing while it has none to read, or nobody can say. */
export async function loadDiscussionLink(
  { hasCommunity }: Me,
  courseId: string,
): Promise<JSX.Element | null> {
  if (!hasCommunity) {
    return null;
  }
  const found = await communityPosts({ courseId, limit: '1' }).catch(() => null);
  return found?.ok ? (
    <ShellLink className={styles.entry} href={discussionPath(courseId)}>
      Discussion
    </ShellLink>
  ) : null;
}
