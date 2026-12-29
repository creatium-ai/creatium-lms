import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { heldIn, holds, NAMES, TABLES, visit } from './held-tables.js';

// Finds every statement in the source that names the table of courses, or one that hangs from it,
// and says which of them could still find a deleted course.

const IN_SQL = new RegExp(String.raw`(?<![.\w])(${Object.values(TABLES).join('|')})\b(?!\.)`);
/** `${of}_packages` names one of two of the tables. */
const PUT_TOGETHER = /\$ _packages\b/;

/** The calls that read or change rows. An insert makes new ones, so it cannot find an old one. */
const FINDS = new Set([
  ...['from', 'update', 'delete', '$count'],
  ...['innerJoin', 'leftJoin', 'rightJoin', 'fullJoin', 'crossJoin'],
  ...['innerJoinLateral', 'leftJoinLateral', 'crossJoinLateral'],
]);
/** Nobody was ever enrolled in a deleted course, so an enrolment never leads to one. */
const BY_ENROLMENT = [/\.(from|innerJoin)\(enrolments\b/, /(?<!left )\b(from|join) enrolments\b/];
const BY_ENROLMENT_LISTED = /, enrolments\b/;
/** These keep the courses that have no enrolment, so it guards nothing beside them. */
const KEEPS_EVERY_COURSE =
  /\.(rightJoin|fullJoin|crossJoin)\w*\(|\b(right|full|cross)( outer)? join\b/i;
const RELATIONAL = new RegExp(String.raw`\.query\.(${NAMES})\.find(Many|First)$`);
const CONDITION = /\b(notDeleted(In)?|isDeleted|(page|pictures?|file)CanBeFound)\b/;

export interface Finding {
  /** `courses/delete.ts deleteCourse`: the file and what it is in, without a line that moves. */
  where: string;
  isSafe: boolean;
}

type Declared = Map<string, ts.Node[]>;

const isStatic = (
  node: ts.Node,
): node is ts.TemplateExpression | ts.NoSubstitutionTemplateLiteral =>
  ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node);

const isSql = (node: ts.Node): node is ts.TaggedTemplateExpression =>
  ts.isTaggedTemplateExpression(node) &&
  /^sql\b/.test(node.tag.getText()) &&
  isStatic(node.template);

/** The SQL without what is filled in, which is looked at on its own. */
function wordsOf(template: ts.TemplateLiteral): string {
  return ts.isTemplateExpression(template)
    ? [template.head, ...template.templateSpans.map(({ literal }) => literal)]
        .map(({ text }) => text)
        .join(' $ ')
    : template.text;
}

/** `sql.raw('…')` and `sql.identifier('…')`: SQL or a name that no template shows. */
function spellsTable(node: ts.Node, held: ReadonlySet<string>): boolean {
  if (!ts.isCallExpression(node) || !/^sql\.(raw|identifier)$/.test(node.expression.getText())) {
    return false;
  }
  const [given] = node.arguments;
  if (!ts.isStringLiteral(given) && !ts.isTemplateLiteral(given)) {
    return holds(given, held);
  }
  const words = ts.isStringLiteral(given) ? given.text : wordsOf(given);
  return IN_SQL.test(words) || PUT_TOGETHER.test(words);
}

function templateFinds(template: ts.TemplateLiteral, held: ReadonlySet<string>): boolean {
  return (
    IN_SQL.test(wordsOf(template)) ||
    (ts.isTemplateExpression(template) &&
      template.templateSpans.some(
        ({ expression }) => holds(expression, held) || spellsTable(expression, held),
      ))
  );
}

const calledName = ({ expression }: ts.CallExpression): string =>
  ts.isPropertyAccessExpression(expression) ? expression.name.text : '';

/** `tx.update(courses)`, `db.query.courses.findMany()`, or `from ${courses}` in SQL. */
function finds(node: ts.Node, held: ReadonlySet<string>): boolean {
  if (isSql(node)) {
    return templateFinds(node.template, held);
  }
  if (!ts.isCallExpression(node)) {
    return false;
  }
  if (RELATIONAL.test(node.expression.getText())) {
    return true;
  }
  if (FINDS.has(calledName(node))) {
    return node.arguments.length > 0 && holds(node.arguments[0], held);
  }
  // Inside a template it is the template that is found, with what else it says.
  return !ts.isTemplateSpan(node.parent) && spellsTable(node, held);
}

/** The whole of `db.select().from().where()`, seen from one of its calls. */
function statementAt(node: ts.Node): ts.Node {
  let at = node;
  while (
    (ts.isPropertyAccessExpression(at.parent) && at.parent.expression === at) ||
    (ts.isCallExpression(at.parent) && at.parent.expression === at)
  ) {
    at = at.parent;
  }
  return at;
}

function ownerOf(node: ts.Node): string {
  let at = node;
  while (!ts.isSourceFile(at.parent)) {
    at = at.parent;
  }
  if (ts.isVariableStatement(at)) {
    return at.declarationList.declarations[0].name.getText();
  }
  return ts.isFunctionDeclaration(at) ? (at.name?.text ?? '') : '';
}

/** Everything the file gives a name, wherever in it. */
function declaredIn(file: ts.SourceFile): Declared {
  const declared: Declared = new Map();
  visit(file, (node) => {
    const isNamed = ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node);
    if (isNamed && node.name) {
      const found: string[] = [];
      visit(node.name, (part) => {
        if (ts.isIdentifier(part)) {
          found.push(part.text);
        }
      });
      found.forEach((name) => declared.set(name, [...(declared.get(name) ?? []), node]));
    }
  });
  return declared;
}

/** The statement with all it names in its own file: a condition is often written beside it. */
function wholeTextOf(statement: ts.Node, declared: Declared): string {
  const seen = new Set<ts.Node>([statement]);
  for (const node of seen) {
    visit(node, (part) => {
      if (ts.isIdentifier(part)) {
        declared.get(part.text)?.forEach((one) => seen.add(one));
      }
    });
  }
  return [...seen].map((node) => node.getText()).join('\n');
}

const isByEnrolment = (text: string): boolean =>
  !KEEPS_EVERY_COURSE.test(text) &&
  (BY_ENROLMENT.some((way) => way.test(text)) || BY_ENROLMENT_LISTED.test(text));

export function findingsIn(name: string, source: string): Finding[] {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
  const declared = declaredIn(file);
  const held = heldIn(file);
  const statements = new Set<ts.Node>();
  visit(file, (node) => {
    if (finds(node, held)) {
      statements.add(isSql(node) ? node : statementAt(node));
    }
  });
  return [...statements].map((statement) => ({
    where: `${name} ${ownerOf(statement)}`,
    isSafe: CONDITION.test(wholeTextOf(statement, declared)) || isByEnrolment(statement.getText()),
  }));
}

/** Every file of the package that runs. */
export function sourcesIn(root: string): { name: string; source: string }[] {
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((name) => name.split(path.sep).join('/'))
    .filter((name) => name.endsWith('.ts') && !/(^|\/)(__tests__|schema)\//.test(name))
    .map((name) => ({ name, source: readFileSync(path.join(root, name), 'utf8') }));
}
