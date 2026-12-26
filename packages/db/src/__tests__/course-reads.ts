import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Finds every statement in the source that names the table of courses, or one that hangs from it,
// and says which of them could still find a deleted course.

const TABLES = {
  courses: 'courses',
  courseItems: 'course_items',
  courseModules: 'course_modules',
  coursePictures: 'course_pictures',
  scormPackages: 'scorm_packages',
  cmi5Packages: 'cmi5_packages',
  lessonPages: 'lesson_pages',
  lessonPictures: 'lesson_pictures',
} as const;
const NAMES = Object.keys(TABLES);
const IN_SQL = new RegExp(String.raw`(?<![.\w])(${Object.values(TABLES).join('|')})\b(?!\.)`);

/** The calls that read or change rows. An insert makes new ones, so it cannot find an old one. */
const FINDS = new Set(['from', 'innerJoin', 'leftJoin', 'update', 'delete', '$count']);
/** Nobody was ever enrolled in a deleted course, so an enrolment never leads to one. */
const BY_ENROLMENT = [/\.(from|innerJoin)\(enrolments\b/, /(?<!left )\b(from|join) enrolments\b/];
const BY_ENROLMENT_LISTED = /, enrolments\b/;
const CONDITION = /\b(notDeleted(In)?|isDeleted|(page|pictures?)CanBeFound)\b/;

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
function wordsOf({ template }: ts.TaggedTemplateExpression): string {
  return ts.isTemplateExpression(template)
    ? [template.head, ...template.templateSpans.map(({ literal }) => literal)]
        .map(({ text }) => text)
        .join(' $ ')
    : template.text;
}

const namesTable = (node: ts.Node | undefined): boolean =>
  node !== undefined &&
  NAMES.some((name) => new RegExp(String.raw`^(schema\.)?${name}$`).test(node.getText()));

/** `tx.update(courses)`, or `from ${courses}` in SQL. */
function finds(node: ts.Node): boolean {
  if (isSql(node)) {
    const { template } = node;
    return (
      IN_SQL.test(wordsOf(node)) ||
      (ts.isTemplateExpression(template) &&
        template.templateSpans.some(({ expression }) => namesTable(expression)))
    );
  }
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    FINDS.has(node.expression.name.text) &&
    namesTable(node.arguments[0])
  );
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

function visit(node: ts.Node, see: (node: ts.Node) => void): void {
  see(node);
  node.forEachChild((child) => visit(child, see));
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
  BY_ENROLMENT.some((way) => way.test(text)) || BY_ENROLMENT_LISTED.test(text);

export function findingsIn(name: string, source: string): Finding[] {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
  const declared = declaredIn(file);
  const statements = new Set<ts.Node>();
  visit(file, (node) => {
    if (finds(node)) {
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
