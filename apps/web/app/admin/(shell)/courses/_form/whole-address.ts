const BARE = /^(?:[a-z\d-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i;

/** What a file ends in and a site hardly ever. Those with a digit in them no site ends in at all. */
const FILE_ENDINGS = new Set(
  (
    'pdf doc docx ppt pptx xls xlsx odt ods odp rtf txt csv htm html xml json epub zip rar ' +
    'webm mov avi wav ogg vtt srt jpg jpeg png gif svg webp'
  ).split(' '),
);

const isFileName = (typed: string): boolean =>
  !/[/?#:]/.test(typed) && FILE_ENDINGS.has(typed.split('.').at(-1)?.toLowerCase() ?? '');

/** "example.org/guide", as copied from a browser that leaves out the https:// it opens it with. */
export const withScheme = (typed: string): string => {
  const url = typed.trim();
  return BARE.test(url) && !isFileName(url) ? `https://${url}` : typed;
};
