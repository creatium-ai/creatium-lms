import type { PageBlock, PageDoc, PageList, PageParagraph } from '@open-lms/contracts';

export const line = (text: string): PageParagraph => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});
const heading = (text: string): PageBlock => ({
  type: 'heading',
  attrs: { level: 2 },
  content: [{ type: 'text', text }],
});
const note = (text: string): PageBlock => ({ type: 'note', content: [line(text)] });
const list = (type: 'bulletList' | 'orderedList', ...items: string[]): PageList => ({
  type,
  content: items.map((item) => ({ type: 'listItem', content: [line(item)] })),
});
const checks = (...items: string[]): PageList => ({
  type: 'taskList',
  content: items.map((item) => ({
    type: 'taskItem',
    attrs: { checked: false },
    content: [line(item)],
  })),
});
const fold = (title: string, text: string): PageBlock => ({
  type: 'details',
  content: [
    { type: 'detailsSummary', content: [{ type: 'text', text: title }] },
    { type: 'detailsContent', content: [line(text)] },
  ],
});
const answered = (question: string): PageBlock => fold(question, 'Its answer.');
const page = (...content: PageBlock[]): PageDoc => ({ type: 'doc', content });

/** Ways to start a page. Every line says what to write in its place. */
export const TEMPLATES: readonly { name: string; doc: PageDoc }[] = [
  {
    name: 'Short lesson',
    doc: page(
      line('Say in one or two sentences why this matters.'),
      heading('What you will learn'),
      list('bulletList', 'First thing', 'Second thing', 'Third thing'),
      heading('The idea'),
      line('Explain the idea in plain words.'),
      heading('An example'),
      line('Tell a short story that shows it.'),
      note('The one thing to remember.'),
    ),
  },
  {
    name: 'Step by step',
    doc: page(
      line('Say what people can do after these steps.'),
      heading('Before you start'),
      checks('What you need', 'What to have open'),
      heading('Steps'),
      list('orderedList', 'Do this first', 'Then do this', 'Check that it worked'),
      note('What often goes wrong, and what to do then.'),
    ),
  },
  {
    name: 'Case',
    doc: page(
      heading('The situation'),
      line('Who is it about, and what happened?'),
      heading('Your turn'),
      line('Ask what the reader would do.'),
      fold('One good answer', 'Say what worked, and why.'),
      heading('What to take from it'),
      list('bulletList', 'First point', 'Second point'),
    ),
  },
  {
    name: 'Questions and answers',
    doc: page(
      line('Say who asks these questions.'),
      answered('First question'),
      answered('Second question'),
      answered('Third question'),
    ),
  },
];
