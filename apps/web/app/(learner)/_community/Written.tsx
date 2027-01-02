'use client';

import type { CommunityReply } from '@open-lms/contracts';
import { Avatar } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { LinkedText } from '../../_ui/LinkedText';
import { textParts } from '../../_ui/text-parts';
import { LocalDate } from '../_courses/LocalDate';
import { edit } from './actions';
import styles from './community.module.css';
import { useChange } from './useChange';
import { useWriting } from './useWriting';
import { nameOf } from './words';
import { WriteForm } from './WriteForm';
import { WrittenMenu } from './WrittenMenu';

/** A reply, or a post, which has a title and can be pinned and closed. */
export type WrittenItem = CommunityReply & {
  post?: { title: string; pinned: boolean; closed: boolean };
};
export interface WrittenProps {
  item: WrittenItem;
  /** The reader runs the space. */
  moderates: boolean;
  /** The list it is in, to go to once the post is gone. */
  space: string;
}

function Edit({ item, onClose }: { item: WrittenItem; onClose: () => void }): JSX.Element {
  const hasTitle = item.post !== undefined;
  const writing = useWriting({ title: item.post?.title ?? '', text: item.text }, hasTitle);
  const { busy, error, run } = useChange();
  const submit = async () => {
    const body = { ...writing.sent, version: item.version };
    if (await run(() => edit(item.id, body))) {
      onClose();
    }
  };
  return (
    <WriteForm
      writing={writing}
      text={{ label: 'Text', placeholder: 'Write something' }}
      hasTitle={hasTitle}
      button="Save"
      busy={busy}
      error={error}
      onSubmit={() => void submit()}
      onClose={onClose}
    />
  );
}

/** What one person wrote, with who and when, and what the reader can do with it. */
export function Written({ item, ...rest }: WrittenProps): JSX.Element {
  const [edits, setEdits] = useState(false);
  const { author, at, edited, text } = item;
  return (
    <article className={styles.written}>
      <Avatar name={nameOf(author)} />
      <div className={styles.words}>
        <header>
          <p className={styles.facts}>
            <strong>{nameOf(author)}</strong>
            <LocalDate iso={at} short />
            {edited ? <span>Edited</span> : null}
          </p>
          <WrittenMenu item={item} {...rest} onEdit={() => setEdits(true)} />
        </header>
        {edits ? (
          <Edit item={item} onClose={() => setEdits(false)} />
        ) : (
          <p className={styles.text}>
            <LinkedText parts={textParts(text)} />
          </p>
        )}
      </div>
    </article>
  );
}
