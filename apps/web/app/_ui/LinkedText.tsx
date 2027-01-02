import type { JSX } from 'react';
import type { TextPart } from './text-parts';

/** A text that somebody wrote, with its addresses as links to a new tab. */
export function LinkedText({ parts }: { parts: readonly TextPart[] }): JSX.Element {
  return (
    <>
      {parts.map(({ text, href }, index) =>
        href === undefined ? (
          text
        ) : (
          <a key={index} dir="ltr" href={href} target="_blank" rel="noopener noreferrer nofollow">
            {text}
          </a>
        ),
      )}
    </>
  );
}
