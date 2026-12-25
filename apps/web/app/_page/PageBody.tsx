'use client';

import type { PageBlock, PageButton, PageDoc, PagePicture } from '@open-lms/contracts';
import type { JSX, ReactNode } from 'react';
import { EmbedHere } from './EmbedHere';
import { FoldOut, Note, TableHere } from './PageBoxes';
import * as S from './page-styles';
import { PageVideo } from './PageVideo';
import { isWeb, List, Paragraph, Parts, Words } from './PageWords';

export interface PageBodyProps {
  doc: PageDoc;
  /** The address of a picture here: a learner's is not that of its author. */
  pictureAt: (pictureId: string) => string;
  /** The package of the lesson, for its place in the page. Without it nothing is drawn there. */
  packaged?: ReactNode;
}

type PartProps = Pick<PageBodyProps, 'pictureAt' | 'packaged'> & { block: PageBlock };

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

function Media({ block, pictureAt, packaged }: PartProps): JSX.Element | null {
  switch (block.type) {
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
    case 'package':
      return packaged ? <S.Packaged>{packaged}</S.Packaged> : null;
    default:
      return null;
  }
}

function Heading({ attrs, content }: Extract<PageBlock, { type: 'heading' }>): JSX.Element {
  const Tag = attrs.level === 2 ? 'h2' : 'h3';
  return (
    <Tag>
      <Words content={content} />
    </Tag>
  );
}

function Block({ block, ...around }: PartProps): JSX.Element {
  switch (block.type) {
    case 'paragraph':
      return <Paragraph {...block} />;
    case 'heading':
      return <Heading {...block} />;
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
      return <Note {...block} />;
    case 'table':
      return <TableHere {...block} />;
    case 'details':
      return <FoldOut {...block} />;
    case 'horizontalRule':
      return <hr />;
    default:
      return <Media block={block} {...around} />;
  }
}

/** What someone wrote as a lesson, drawn part by part. Nothing in it is ever read as HTML. */
export const PageBody = ({ doc, ...around }: PageBodyProps): JSX.Element => (
  <S.PageText>
    {doc.content.map((block, at) => (
      <Block key={at} block={block} {...around} />
    ))}
  </S.PageText>
);
