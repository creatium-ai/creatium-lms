// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const APP = join(__dirname, '..');
const BRITISH =
  /\b(enrol|enrols|enrolments?|organis(ations?|e|ed|ing)|colour(s|ed|ing)?|recognis(e|es|ed|ing)|cancell(ed|ing)|labell(ed|ing)|licences?|programmes?|behaviours?|favourites?|centres?|catalogues?|grey)\b/i;
/** Writes a line in the log, where people search for the words it has. */
const LOGS = 'changed';

const files = readdirSync(APP, { recursive: true, encoding: 'utf8' }).filter(
  (file) => /\.(tsx?|md)$/.test(file) && !file.includes('__tests__'),
);

const isLogged = ({ parent }: ts.Node): boolean =>
  ts.isCallExpression(parent) && parent.expression.getText() === LOGS;

/** One lowercase word is a key, a code or an address. With a space beside it, it joins a sentence. */
const isCode = (text: string): boolean => /^[^\sA-Z]\S*$/.test(text);

/** The British texts of a module: not its comments, names, keys or log lines. */
function britishTexts(file: string, source: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    const isText = ts.isStringLiteral(node) || ts.isTemplateLiteralToken(node);
    const isRead = ts.isJsxText(node) || (isText && !isCode(node.text) && !isLogged(node));
    if (isRead && BRITISH.test(node.text)) {
      found.push(node.text.trim());
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true));
  return found;
}

/** A guide is all text. */
const britishIn = (file: string, source: string): string[] =>
  file.endsWith('.md')
    ? source.split('\n').filter((line) => BRITISH.test(line))
    : britishTexts(file, source);

describe('the words of the app', () => {
  it('finds the pages and the guides', () => {
    expect(files.length).toBeGreaterThan(1000);
    expect(files.filter((file) => file.endsWith('.md')).length).toBeGreaterThan(10);
  });

  it('would notice a British word a person reads, and no other', () => {
    const source = `
      // The organisation of a comment
      const enrolment = is('organisation') ? 'Enrols' : \`\${colour} colours\`;
      changed('invite cancelled', id);
      <a title="Your organisation" href="/admin/organisation">grey</a>`;
    expect(britishTexts('a.tsx', source)).toEqual([
      'Enrols',
      'colours',
      'Your organisation',
      'grey',
    ]);
  });

  it('has US spelling everywhere', () => {
    const british = files.flatMap((file) => {
      const source = readFileSync(join(APP, file), 'utf8');
      const texts = BRITISH.test(source) ? britishIn(file, source) : [];
      return texts.map((text) => `${file}: ${text}`);
    });
    expect(british).toEqual([]);
  });
});
