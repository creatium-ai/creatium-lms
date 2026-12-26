'use client';

import type { PageBlock, PageButton, PageDoc, PagePicture } from '@open-lms/contracts';
import { useEffect, useRef, type JSX } from 'react';
import { EmbedHere } from './EmbedHere';
import { FoldOut, Note, TableHere } from './PageBoxes';
import * as S from './page-styles';
import { PageVideo } from './PageVideo';
import { Footnotes, footnotesOf, NotesHere } from './Footnotes';
import { headingId, headingsOf } from './headings';
import { placed } from './line-look';
import { PageContents } from './PageContents';
import { List, Paragraph, Parts, Words } from './PageWords';
import { isWeb } from './word-mark';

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
  const { pictureId, alt, size, side, caption } = attrs;
  return (
    <S.Figure data-side={side} data-size={size}>
      <S.Picture src={pictureAt(pictureId)} alt={alt} data-size={size} loading="lazy" />
      {caption ? <S.Caption>{caption}</S.Caption> : null}
    </S.Figure>
  );
}

function Media({ block, pictureAt }: PartProps): JSX.Element | null {
  switch (block.type) {
    case 'horizontalRule':
      return <hr />;
    case 'video':
      return (
        <S.Figure>
          <PageVideo url={block.attrs.url} />
        </S.Figure>
      );
    case 'embed':
      return (
        <S.Figure>
          <EmbedHere {...block.attrs} />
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

type HeadingProps = Extract<PageBlock, { type: 'heading' }> & { at: number };

function Heading({ attrs, content, at }: HeadingProps): JSX.Element {
  const Tag = attrs.level === 2 ? 'h2' : 'h3';
  return (
    <Tag id={headingId(at)} {...placed(attrs)}>
      <Words content={content} />
    </Tag>
  );
}

function Block({ block, pictureAt, at }: PartProps & { at: number }): JSX.Element {
  switch (block.type) {
    case 'paragraph':
      return <Paragraph {...block} />;
    case 'heading':
      return <Heading {...block} at={at} />;
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      return <List {...block} />;
    case 'blockquote':
      return (
        <blockquote>
          <Parts content={block.content} />
        </blockquote>
      );
    case 'note':
      return <Note {...block} />;
    case 'table':
      return <TableHere {...block} />;
    case 'details':
      return <FoldOut {...block} />;
    default:
      return <Media block={block} pictureAt={pictureAt} />;
  }
}

/** Nothing before the page has a heading to go to. */
function Contents({ doc }: Pick<PageBodyProps, 'doc'>): JSX.Element | null {
  const headings = headingsOf(doc);
  return headings.length > 0 ? <PageContents headings={headings} /> : null;
}

/** What someone wrote as a lesson, drawn part by part. Nothing in it is ever read as HTML. */
export function PageBody({ doc, pictureAt }: PageBodyProps): JSX.Element {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // On a shared link or reload, the browser looks for the heading before the lesson arrives.
    const id = window.location.hash.slice(1);
    if (/^page-part-[0-9]+$/.test(id)) {
      const heading = document.getElementById(id);
      if (heading && page.current?.contains(heading)) {
        heading.scrollIntoView({ block: 'start' });
      }
    }
  }, []);
  return (
    <NotesHere value={footnotesOf(doc)}>
      <S.PageText ref={page}>
        {doc.content.map((block, at) =>
          block.type === 'contents' ? (
            <Contents key={at} doc={doc} />
          ) : (
            <Block key={at} at={at} block={block} pictureAt={pictureAt} />
          ),
        )}
        <Footnotes />
      </S.PageText>
    </NotesHere>
  );
}
