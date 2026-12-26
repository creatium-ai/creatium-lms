'use client';

import type {
  PageCheckItem,
  PageInline,
  PageList,
  PageMark,
  PageParagraph,
} from '@open-lms/contracts';
import { Fragment, type JSX, type ReactNode } from 'react';
import { placed } from './line-look';
import { PageMath } from './PageMath';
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

function Part({ part }: { part: PageInline }): ReactNode {
  switch (part.type) {
    case 'text':
      return markedWords(part.text, part.marks);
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

function readPart(part: PageInline): string {
  if (part.type === 'math') {
    return part.attrs.tex;
  }
  return part.type === 'text' ? part.text : ' ';
}

const wordsIn = ({ content }: PageCheckItem, index: number): string =>
  content
    .filter((part) => part.type === 'paragraph')
    .map((line) => line.content?.map(readPart).join(''))
    .join(' ')
    .trim() || `Checklist item ${index + 1}`;

/** A learner can tick these for themselves. What they tick is not kept. */
const Check = ({ item, index }: { item: PageCheckItem; index: number }): JSX.Element => (
  <li>
    <label>
      <input
        type="checkbox"
        aria-label={wordsIn(item, index)}
        defaultChecked={item.attrs.checked}
      />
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
          <Check key={at} item={item} index={at} />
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
