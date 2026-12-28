import type { PageMark } from '@open-lms/contracts';
import type { ReactNode } from 'react';
import { colored } from './word-colors';

export const isWeb = (href: string): boolean => /^https?:\/\//i.test(href);

const TAGS = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strike: 's',
  code: 'code',
  subscript: 'sub',
  superscript: 'sup',
} as const;

/** Words with one more thing about them. */
export function marked(inside: ReactNode, mark: PageMark): ReactNode {
  switch (mark.type) {
    case 'link':
      // The API lets no other address in. This is the last place one could do harm.
      return isWeb(mark.attrs.href) ? (
        <a href={mark.attrs.href} target="_blank" rel="noopener noreferrer">
          {inside}
        </a>
      ) : (
        inside
      );
    case 'color':
      return <span {...colored(mark.type, mark.attrs.color)}>{inside}</span>;
    case 'highlight':
      return <mark {...colored(mark.type, mark.attrs.color)}>{inside}</mark>;
    case 'font':
      return <span data-word-font={mark.attrs.name}>{inside}</span>;
    case 'size':
      return <span data-size={mark.attrs.size}>{inside}</span>;
    default: {
      const Tag = TAGS[mark.type];
      return <Tag>{inside}</Tag>;
    }
  }
}
