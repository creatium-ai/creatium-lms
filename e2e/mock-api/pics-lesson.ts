// A written lesson with every part a page can have, for pictures of the learner pages.
import type { PageBlock, PageDoc, PageInline, PageParagraph } from '@open-lms/contracts';

export const WRITTEN_PAGE = 'c0ffee00-0000-4000-8000-000000000013';
const PICTURE = 'c0ffee00-0000-4000-8000-000000000014';

const text = (words: string): PageInline => ({ type: 'text', text: words });
const line = (...content: PageInline[]): PageParagraph => ({ type: 'paragraph', content });
const says = (words: string) => line(text(words));
const heading = (level: 2 | 3, words: string): PageBlock => ({
  type: 'heading',
  attrs: { level },
  content: [text(words)],
});
const list = (type: 'bulletList' | 'orderedList', ...items: string[]): PageBlock => ({
  type,
  content: items.map((words) => ({ type: 'listItem', content: [says(words)] })),
});
const row = (type: 'tableHeader' | 'tableCell', ...cells: string[]) => ({
  type: 'tableRow' as const,
  content: cells.map((words) => ({ type, content: [says(words)] })),
});

export const writtenLesson: PageDoc = {
  type: 'doc',
  content: [
    says(
      'When somebody says the price is too high, they often mean something else. Find out what it is before you talk about money.',
    ),
    heading(2, 'Listen first'),
    line(
      text('Let the other person finish. Then say in your own words what you heard.'),
      {
        type: 'footnote',
        attrs: { text: 'One sentence is enough. It shows that you listened.' },
      },
      text(' Ask one question before you answer.'),
    ),
    list(
      'bulletList',
      'What do they compare the price with?',
      'Who else decides?',
      'What happens if they wait?',
    ),
    {
      type: 'note',
      content: [says('A question is not a no. Most people ask because they want it.')],
    },
    heading(2, 'Three answers that help'),
    {
      type: 'table',
      content: [
        row('tableHeader', 'They say', 'You ask'),
        row('tableCell', 'It is too expensive', 'What did you expect it to cost?'),
        row('tableCell', 'We have no budget', 'When do you plan the next one?'),
        row('tableCell', 'Another one is cheaper', 'What does it leave out?'),
      ],
    },
    {
      type: 'image',
      attrs: {
        pictureId: PICTURE,
        alt: 'Two chairs at a table',
        size: 'medium',
        caption: 'Sit beside them, not across.',
      },
    },
    heading(3, 'In this order'),
    list(
      'orderedList',
      'Listen to the end.',
      'Ask one question.',
      'Answer that, and nothing else.',
    ),
    { type: 'blockquote', content: [says('I thought you would argue. You asked.')] },
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [{ type: 'text', text: 'If they still say no' }] },
        { type: 'detailsContent', content: [says('Thank them, and ask when to call again.')] },
      ],
    },
    { type: 'button', attrs: { label: 'Practice it', url: 'https://example.test/practice' } },
  ],
};
