import { expect, it } from 'vitest';
import { fileNameOf } from '../names.js';

it.each([
  ['Fire safety', 'Fire safety.zip'],
  ['Brände löschen', 'Brände löschen.zip'],
  ['Sales 1/2: "Why?"', 'Sales 1 2 Why.zip'],
  ['..\\..\\up', 'up.zip'],
  ['Line\nbreak\u0000 and \u202Egnp', 'Line break and gnp.zip'],
  ['The end...', 'The end.zip'],
  ['???', 'course.zip'],
  ['x'.repeat(300), `${'x'.repeat(60)}.zip`],
  ['🔥'.repeat(150), `${'🔥'.repeat(60)}.zip`],
])('names the file after the course: %j', (title, name) => {
  expect(fileNameOf(title)).toBe(name);
});
