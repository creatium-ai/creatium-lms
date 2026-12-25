'use client';

import type {
  PageBlock,
  PageButton,
  PageDoc,
  PageInline,
  PageList,
  PageParagraph,
  PagePicture,
} from '@open-lms/contracts';
import { Fragment, type JSX, type ReactNode } from 'react';
import * as S from './page-styles';
import { PageVideo } from './PageVideo';

type Text = Extract<PageInline, { type: 'text' }>;
type Mark = NonNullable<Text['marks']>[number];

const isWeb = (href: string): boolean => /^https?:\/\//i.test(href);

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
const Words = ({ content = [] }: { content?: readonly PageInline[] }): JSX.Element => (
  <>
    {content.map((part, at) => (
      <Fragment key={at}>
        {part.type === 'text' ? (part.marks ?? []).reduce<ReactNode>(marked, part.text) : <br />}
      </Fragment>
    ))}
  </>
);

const Paragraph = ({ content }: PageParagraph): JSX.Element => (
  <p>{content?.length ? <Words content={content} /> : <br />}</p>
);

function List({ type, content }: PageList): JSX.Element {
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

export interface PageBodyProps {
  doc: PageDoc;
  /** The address of a picture here: a learner's is not that of its author. */
  pictureAt: (pictureId: string) => string;
}

type PartProps = Pick<PageBodyProps, 'pictureAt'> & { block: PageBlock };

/** A link only to a web page, as for the links among the words. */
const ButtonTo = ({ label, url }: PageButton['attrs']): JSX.Element =>
  isWeb(url) ? (
    <S.GoTo href={url} target="_blank" rel="noopener noreferrer">
      {label}
    </S.GoTo>
  ) : (
    <>{label}</>
  );

function PictureHere({ attrs, pictureAt }: PagePicture & Pick<PageBodyProps, 'pictureAt'>) {
  const { pictureId, alt, size, caption } = attrs;
  return (
    <S.Figure>
      <S.Picture src={pictureAt(pictureId)} alt={alt} data-size={size} loading="lazy" />
      {caption ? <S.Caption>{caption}</S.Caption> : null}
    </S.Figure>
  );
}

function Media({ block, pictureAt }: PartProps): JSX.Element | null {
  switch (block.type) {
    case 'video':
      return (
        <S.Figure>
          <PageVideo url={block.attrs.url} />
        </S.Figure>
      );
    case 'image':
      return <PictureHere {...block} pictureAt={pictureAt} />;
    case 'button':
      return (
        <S.Figure>
          <ButtonTo {...block.attrs} />
        </S.Figure>
      );
    default:
      return null;
  }
}

/** Lines and lists, as they are in a list, a quote and a note. */
const Parts = ({ content }: { content: readonly (PageParagraph | PageList)[] }): JSX.Element => (
  <>
    {content.map((part, at) =>
      part.type === 'paragraph' ? <Paragraph key={at} {...part} /> : <List key={at} {...part} />,
    )}
  </>
);

function Block({ block, pictureAt }: PartProps): JSX.Element {
  switch (block.type) {
    case 'paragraph':
      return <Paragraph {...block} />;
    case 'heading': {
      const Tag = block.attrs.level === 2 ? 'h2' : 'h3';
      return (
        <Tag>
          <Words content={block.content} />
        </Tag>
      );
    }
    case 'bulletList':
    case 'orderedList':
      return <List {...block} />;
    case 'blockquote':
      return (
        <blockquote>
          <Parts content={block.content} />
        </blockquote>
      );
    case 'note':
      return (
        <aside role="note">
          <Parts content={block.content} />
        </aside>
      );
    case 'horizontalRule':
      return <hr />;
    default:
      return <Media block={block} pictureAt={pictureAt} />;
  }
}

/** What someone wrote as a lesson, drawn part by part. Nothing in it is ever read as HTML. */
export const PageBody = ({ doc, pictureAt }: PageBodyProps): JSX.Element => (
  <S.PageText>
    {doc.content.map((block, at) => (
      <Block key={at} block={block} pictureAt={pictureAt} />
    ))}
  </S.PageText>
);
