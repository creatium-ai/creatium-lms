import type { CSSObject, Theme } from '@mui/material/styles';

const WIDTH = { small: '40%', medium: '55%' } as const;

/** What starts on a line of its own, under a picture that stands beside the words. */
const UNDER = ':is(h2, h3, hr, aside, details, [data-table], .tableWrapper, [data-type="details"])';

/**
 * Pictures with the words around them. While a page is written, a picture is in a box of the editor:
 * then that box stands at the side. A phone has no room for both, so there it has its own lines.
 */
export function beside(theme: Theme, boxOf = (figure: string): string => figure): CSSObject {
  const at = (side: string): string => `& ${boxOf(`figure[data-side="${side}"]`)}`;
  const sized = (size: string): string => `& ${boxOf(`figure[data-side][data-size="${size}"]`)}`;
  return {
    '&::after': { content: '""', display: 'block', clear: 'both' },
    [theme.breakpoints.up('sm')]: {
      [at('start')]: { float: 'inline-start', margin: '0.4em 28px 0.8em 0' },
      [at('end')]: { float: 'inline-end', margin: '0.4em 0 0.8em 28px' },
      [sized('small')]: { width: WIDTH.small },
      [sized('medium')]: { width: WIDTH.medium },
      '& figure[data-side] img[data-size]': { maxWidth: '100%', width: '100%' },
      // Keep markers, indentation and the quote border together beside the float.
      '& > :is(ul, ol, blockquote)': { display: 'flow-root' },
      '& > blockquote > :last-child': { marginBottom: 0 },
      [`& > ${UNDER}`]: { clear: 'both' },
    },
  };
}
