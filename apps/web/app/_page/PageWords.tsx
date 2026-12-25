'use client';

import type { PageInline, PageList, PageMark, PageParagraph } from '@open-lms/contracts';
import { Fragment, type JSX, type ReactNode } from 'react';
import { marked } from './word-mark';

// The editor puts the color inside the link. Keep that order even for older pages.
function markedWords(text: string, marks: readonly PageMark[] = []): ReactNode {
  const link = marks.find((mark) => mark.type === 'link');
  const words = marks.reduce<ReactNode>(
    (inside, mark) => (mark.type === 'link' ? inside : marked(inside, mark)),
    text,
  );
  return link ? marked(words, link) : words;
}

/** A page never changes while it is read, so a part's place in it is its key. */
export const Words = ({ content = [] }: { content?: readonly PageInline[] }): JSX.Element => (
  <>
    {content.map((part, at) => (
      <Fragment key={at}>
        {part.type === 'text' ? markedWords(part.text, part.marks) : <br />}
      </Fragment>
    ))}
  </>
);

export const Paragraph = ({ content }: PageParagraph): JSX.Element => (
  <p>{content?.length ? <Words content={content} /> : <br />}</p>
);

export function List({ type, content }: PageList): JSX.Element {
  const Tag = type === 'bulletList' ? 'ul' : 'ol';
  return (
    <Tag>
      {content.map((item, at) => (
        <li key={at}>
          <Parts content={item.content} />
        </li>
      ))}
    </Tag>
  );
}

/** Lines and lists, as they are in a list, a quote and a note. */
export const Parts = ({
  content,
}: {
  content: readonly (PageParagraph | PageList)[];
}): JSX.Element => (
  <>
    {content.map((part, at) =>
      part.type === 'paragraph' ? <Paragraph key={at} {...part} /> : <List key={at} {...part} />,
    )}
  </>
);
