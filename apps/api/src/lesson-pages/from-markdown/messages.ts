import {
  MAX_LIST_DEPTH,
  MAX_PAGE_PICTURES,
  MAX_PAGE_VIDEOS,
  MAX_PICTURE_TEXT_LENGTH,
} from '@open-lms/contracts';

/** One sentence for each thing that does not fit. It tells an assistant how to write it instead. */
export const SAY = {
  code: "Code can't be written here: write it as plain words, without backticks and without an indent of four spaces.",
  table:
    "A table can't be written here: write each row as an item of a list, or leave it for a person to add in the LMS.",
  html: 'A page has no place for HTML: use Markdown, a backslash at the end of a line for a line break, and \\< for the sign itself.',
  struck: "Words can't be struck out here: leave them out, or write \\~ for the sign itself.",
  reference:
    "An address goes in the link itself, as [words](https://...): footnotes and addresses below the text can't be written here.",
  underlined:
    'Do not underline words with === or ---: write ## before them for a heading, or leave an empty line above --- for a line.',
  topHeading:
    'The first level is the title of the lesson: write ## for a section and ### for one under it.',
  link: 'A link needs a full http or https address, without spaces, a name or a password: [words](https://...).',
  linkTitle: 'A link has no title on a page: leave out the words in quotes after the address.',
  linkWords: 'Write the words between the square brackets of the link: nobody can see one without.',
  picture:
    'A picture can only be one that is in the LMS, as ![description](picture:its-id): leave this one out, a person can add it there.',
  pictureText: `Say what is in the picture in ${MAX_PICTURE_TEXT_LENGTH} characters or fewer.`,
  video: 'A video needs a full https address: @[video](https://...).',
  ownLine: 'A picture or a video stands on a line of its own, outside of words, lists and quotes.',
  inList:
    'A list holds only words and other lists: end the list before a heading, a quote, a line, a picture or a video.',
  inQuote: 'A quote holds only paragraphs: end it before a list, a heading or another quote.',
  tooDeep: `Lists can be ${MAX_LIST_DEPTH} deep and no more: move this one further out.`,
  firstNumber:
    'A numbered list starts at 1: indent what belongs to an item by three spaces so the list goes on, or write 5\\. when it is not a list.',
  character: 'This line has a character that cannot be kept: leave it out.',
  pictures: `A page holds ${MAX_PAGE_PICTURES} pictures at most: take out this one and those after it.`,
  videos: `A page holds ${MAX_PAGE_VIDEOS} videos at most: take out this one and those after it.`,
  tooLong: 'The page is too long from here on: make it shorter, or put the rest in another lesson.',
  other: 'This part cannot be kept as it is written: write it in a simpler way.',
} as const;

const blockNames = (blocks: readonly number[], missing: number): string => {
  const numbers = blocks.join(', ');
  if (blocks.length === 1) {
    return `block ${numbers}`;
  }
  return missing === blocks.length ? `blocks ${numbers}` : `one of blocks ${numbers}`;
};

/** About a part of the old page the assistant only saw a note of. */
export const sayUnseen = {
  missing: (note: string, blocks: readonly number[], missing: number) =>
    `Not all of ${blockNames(blocks, missing)} of the page is shown to you, and its note is missing: put it back exactly as you read it, with "${note}".`,
  changed: (note: string) =>
    `Not all of the part with "${note}" is shown to you: this part can be moved or left as it is, its words can only be changed in the LMS, so send it exactly as you read it, with an empty line before and after.`,
  twice: (note: string) =>
    `"${note}" stands here more often than on the page: a part that is not shown can be moved but not copied, so take this one out.`,
  nothing: (note: string) =>
    `"${note}" stands for nothing on this page: take it out, as only a part that was there can be kept.`,
};
