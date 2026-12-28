'use client';

import { pagePictures } from '@open-lms/contracts';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { PAGE_CALLS, thumbnailAt, thumbnailSource } from '../../_write/pages-client';
import * as S from './styles';

/** Never turn a pasted link or a third-party image into a request from every author. */
function localPicture(source?: string | null): string | null {
  if (!source || typeof window === 'undefined') {
    return null;
  }
  let url: URL;
  try {
    url = new URL(source, window.location.origin);
  } catch {
    return null;
  }
  if (
    url.origin !== window.location.origin ||
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    return null;
  }
  return thumbnailSource(url);
}

/** The list only names a page. Read its first image when that card actually comes into view. */
function usePagePicture(id?: string) {
  const frame = useRef<HTMLSpanElement>(null);
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    const node = frame.current;
    if (!id || !node || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    let active = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) {
        return;
      }
      observer.disconnect();
      void PAGE_CALLS.read(id).then((page) => {
        if (!active || !page.ok) {
          return;
        }
        const [first] = pagePictures(page.data.doc);
        if (first) {
          setLoaded({ id, url: thumbnailAt(first) });
        }
      });
    });
    observer.observe(node);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [id]);
  return { frame, picture: loaded && loaded.id === id ? loaded.url : null };
}

interface ThumbnailProps {
  pageId?: string;
  source?: string | null;
  icon: ReactNode;
  children?: ReactNode;
}

/** The same frame holds an item's own picture or a drawing of its kind. */
export function Thumbnail({ source, icon, children, pageId }: ThumbnailProps): JSX.Element {
  const [failed, setFailed] = useState<string | null>(null);
  const own = localPicture(source);
  const { frame, picture } = usePagePicture(own && own !== failed ? undefined : pageId);
  const src = own && own !== failed ? own : picture;
  return (
    <S.Frame ref={frame} aria-hidden="true">
      {src && src !== failed ? (
        <S.Picture
          key={src}
          src={src}
          loading="lazy"
          decoding="async"
          width={320}
          height={180}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(src)}
        />
      ) : (
        <S.Drawing>{icon}</S.Drawing>
      )}
      {children}
    </S.Frame>
  );
}
