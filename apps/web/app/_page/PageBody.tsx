'use client';

import type { PageBlock, PageButton, PageDoc, PagePicture } from '@open-lms/contracts';
import { useEffect, useMemo, useRef, type JSX, type ReactNode } from 'react';
import { EmbedHere } from './EmbedHere';
import { FoldOut, Note, TableHere } from './PageBoxes';
import * as S from './page-styles';
import { PageVideo } from './PageVideo';
import { Footnotes, footnotesOf, NotesHere } from './Footnotes';
import { PlacesHere, useTerms } from './GlossaryMarks';
import { headingId, headingsOf } from './headings';
import { placed } from './line-look';
import { PageContents } from './PageContents';
import { List, Paragraph, Parts, Words } from './PageWords';
import { placesOf } from './term-places';
import { isWeb } from './word-mark';

export interface PageBodyProps {
  doc: PageDoc;
  pictureLoading?: 'eager' | 'lazy';
  /** The address of a picture here: a learner's is not that of its author. */
  pictureAt: (pictureId: string) => string;
  /** The package of the lesson, for its place in the page. Without it nothing is drawn there. */
  packaged?: ReactNode;
}

type PictureProps = Pick<PageBodyProps, 'pictureAt' | 'pictureLoading'>;
type PartProps = PictureProps & Pick<PageBodyProps, 'packaged'> & { block: PageBlock };

/** A link only to a web page, as for the links among the words. */
const ButtonTo = ({ label, url }: PageButton['attrs']): JSX.Element =>
  isWeb(url) ? (
    <S.GoTo href={url} target="_blank" rel="noopener noreferrer">
      {label}
    </S.GoTo>
  ) : (
    <>{label}</>
  );

function PictureHere({ attrs, pictureAt, pictureLoading = 'lazy' }: PagePicture & PictureProps) {
  const { pictureId, alt, decorative, size, side, caption } = attrs;
  return (
    <S.Figure data-side={side} data-size={size}>
      <S.Picture
        src={pictureAt(pictureId)}
        alt={decorative ? '' : alt}
        data-size={size}
        loading={pictureLoading}
      />
      {caption ? <S.Caption>{caption}</S.Caption> : null}
    </S.Figure>
  );
}

function Media({ block, packaged, ...pictures }: PartProps): JSX.Element | null {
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
      return <PictureHere {...block} {...pictures} />;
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

type HeadingProps = Extract<PageBlock, { type: 'heading' }> & { at: number };

function Heading({ attrs, content, at }: HeadingProps): JSX.Element {
  const Tag = attrs.level === 2 ? 'h2' : 'h3';
  return (
    <Tag id={headingId(at)} {...placed(attrs)}>
      <Words content={content} />
    </Tag>
  );
}

function Block({ block, at, ...around }: PartProps & { at: number }): JSX.Element {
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
      return <Media block={block} {...around} />;
  }
}

/** Nothing before the page has a heading to go to. */
function Contents({ doc }: Pick<PageBodyProps, 'doc'>): JSX.Element | null {
  const headings = headingsOf(doc);
  return headings.length > 0 ? <PageContents headings={headings} /> : null;
}

// Late pictures above a shared heading can push it out of view. Stop following as soon as
// the reader takes over, navigates to another fragment, or leaves the page.
function followHeading(page: HTMLElement | null) {
  const hash = window.location.hash;
  if (!page || !/^#page-part-[0-9]+$/.test(hash)) {
    return;
  }
  const heading = page.querySelector(hash);
  if (!heading) {
    return;
  }
  const align = () => {
    if (window.location.hash === hash) {
      heading.scrollIntoView({ block: 'start' });
    }
  };
  align();
  const pending = [...page.querySelectorAll('img')].filter(
    (image) =>
      !image.complete &&
      (image.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
  );
  if (!pending.length) {
    return;
  }
  const place = () => {
    const { top } = heading.getBoundingClientRect();
    return { top, offset: top - page.getBoundingClientRect().top };
  };
  return trackPictures(pending, place, align);
}

function trackPictures(
  pending: HTMLImageElement[],
  place: () => { top: number; offset: number },
  align: () => void,
) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  const options = { signal: controller.signal, once: true, passive: true };
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'hashchange']) {
    window.addEventListener(event, stop, options);
  }
  // Wheel and touch events inside an embedded site do not reach this window.
  // An image can resize before load. That changes the offset within the page,
  // while a reader scrolling only changes the position on screen.
  let previous = place();
  const checkPosition = () => {
    const current = place();
    if (Math.abs(current.offset - previous.offset) > 2) {
      previous = current;
    } else if (Math.abs(current.top - previous.top) > 2) {
      stop();
    }
  };
  window.addEventListener('scroll', checkPosition, { ...options, once: false, capture: true });
  const realign = () => {
    align();
    previous = place();
  };
  for (const image of pending) {
    image.addEventListener('load', realign, options);
  }
  return stop;
}

/** What someone wrote as a lesson, drawn part by part. Nothing in it is ever read as HTML. */
export function PageBody({ doc, ...around }: PageBodyProps): JSX.Element {
  const page = useRef<HTMLDivElement>(null);
  const terms = useTerms();
  const places = useMemo(() => placesOf(doc, terms), [doc, terms]);
  useEffect(() => followHeading(page.current), []);
  return (
    <NotesHere value={footnotesOf(doc)}>
      <PlacesHere value={places}>
        <S.PageText ref={page}>
          {doc.content.map((block, at) =>
            block.type === 'contents' ? (
              <Contents key={at} doc={doc} />
            ) : (
              <Block key={at} at={at} block={block} {...around} />
            ),
          )}
          <Footnotes />
        </S.PageText>
      </PlacesHere>
    </NotesHere>
  );
}
