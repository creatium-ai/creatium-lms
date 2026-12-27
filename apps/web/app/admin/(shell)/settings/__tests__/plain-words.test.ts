// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// An admin of a company can't change the settings of the server, so no screen names one. The
// names are in the guides, for whoever runs the server.
const SETTINGS = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SETTING_NAME = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g;

const sources = readdirSync(SETTINGS, { recursive: true, encoding: 'utf8' }).filter(
  (file) => /\.tsx?$/.test(file) && !file.includes('__tests__'),
);

/** Every setting name in the sentences of a module. A name on its own is a value to compare with. */
function settingNames(file: string, source: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node)) {
      const named = node.text.match(SETTING_NAME) ?? [];
      found.push(...named.filter((name) => ts.isJsxText(node) || name !== node.text));
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true));
  return found;
}

describe('the texts of the settings screens', () => {
  it('finds the modules to check', () => {
    expect(sources.length).toBeGreaterThan(50);
  });

  it('would notice a setting of the server', () => {
    const source = '<p title="Set A_B">C_D{`and E_F ${NOT_THIS}`}{is("G_H")}</p>';
    expect(settingNames('a.tsx', source)).toEqual(['A_B', 'C_D', 'E_F']);
  });

  it('name no setting of the server', () => {
    const named = sources.flatMap((file) =>
      settingNames(file, readFileSync(join(SETTINGS, file), 'utf8')).map(
        (name) => `${file}: ${name}`,
      ),
    );
    expect(named).toEqual([]);
  });
});
