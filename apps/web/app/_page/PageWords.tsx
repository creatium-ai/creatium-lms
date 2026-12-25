'use client';

import type { PageCheckItem, PageInline, PageList, PageParagraph } from '@open-lms/contracts';
import { Fragment, type JSX, type ReactNode } from 'react';
import { FootnoteMark } from './Footnotes';
import { placed } from './line-look';
import { PageMath } from './PageMath';
import { marked } from './word-mark';

function Part({ part }: { part: PageInline }): ReactNode {
  switch (part.type) {
    case 'text':
      return (part.marks ?? []).reduce<ReactNode>(marked, part.text);
    case 'footnote':
      return <FootnoteMark note={part} />;
    case 'math':
      return <PageMath tex={part.attrs.tex} />;
    default:
      return <br />;
  }
}

/** A page never changes while it is read, so a part's place in it is its key. */
export const Words = ({ content = [] }: { content?: readonly PageInline[] }): JSX.Element => (
  <>
    {content.map((part, at) => (
      <Fragment key={at}>
        <Part part={part} />
      </Fragment>
    ))}
  </>
);

export const Paragraph = ({ attrs, content }: PageParagraph): JSX.Element => (
  <p {...placed(attrs)}>{content?.length ? <Words content={content} /> : <br />}</p>
);

const wordsIn = ({ content }: PageCheckItem): string =>
  content
    .flatMap((part) => (part.type === 'paragraph' ? (part.content ?? []) : []))
    .map((part) => (part.type === 'text' ? part.text : ' '))
    .join('');

/** A learner can tick these for themselves. What they tick is not kept. */
const Check = ({ item }: { item: PageCheckItem }): JSX.Element => (
  <li>
    <label>
      <input type="checkbox" aria-label={wordsIn(item)} defaultChecked={item.attrs.checked} />
    </label>
    <div>
      <Parts content={item.content} />
    </div>
  </li>
);

export function List(list: PageList): JSX.Element {
  if (list.type === 'taskList') {
    return (
      <ul data-type={list.type}>
        {list.content.map((item, at) => (
          <Check key={at} item={item} />
        ))}
      </ul>
    );
  }
  const Tag = list.type === 'bulletList' ? 'ul' : 'ol';
  return (
    <Tag>
      {list.content.map((item, at) => (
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
