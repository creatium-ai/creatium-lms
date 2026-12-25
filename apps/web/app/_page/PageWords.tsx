'use client';

import type { PageInline, PageList, PageParagraph } from '@open-lms/contracts';
import { Fragment, type JSX, type ReactNode } from 'react';

type Text = Extract<PageInline, { type: 'text' }>;
type Mark = NonNullable<Text['marks']>[number];

export const isWeb = (href: string): boolean => /^https?:\/\//i.test(href);

function marked(inside: ReactNode, mark: Mark): ReactNode {
  switch (mark.type) {
    case 'bold':
      return <strong>{inside}</strong>;
    case 'italic':
      return <em>{inside}</em>;
    case 'underline':
      return <u>{inside}</u>;
    case 'link':
      // The API lets no other address in. This is the last place one could do harm.
      return isWeb(mark.attrs.href) ? (
        <a href={mark.attrs.href} target="_blank" rel="noopener noreferrer">
          {inside}
        </a>
      ) : (
        inside
      );
  }
}

/** A page never changes while it is read, so a part's place in it is its key. */
export const Words = ({ content = [] }: { content?: readonly PageInline[] }): JSX.Element => (
  <>
    {content.map((part, at) => (
      <Fragment key={at}>
        {part.type === 'text' ? (part.marks ?? []).reduce<ReactNode>(marked, part.text) : <br />}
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
