import ts from 'typescript';

// Which names of one file stand for a table of courses: one can be put in a variable, a list, a
// parameter or an alias, and read from there. Names are not scoped, which only finds too much.

export const TABLES = {
  courses: 'courses',
  courseItems: 'course_items',
  courseModules: 'course_modules',
  coursePictures: 'course_pictures',
  scormPackages: 'scorm_packages',
  cmi5Packages: 'cmi5_packages',
  lessonPages: 'lesson_pages',
  lessonPageVersions: 'lesson_page_versions',
  lessonPictures: 'lesson_pictures',
  lessonFiles: 'lesson_files',
} as const;
export const NAMES = Object.keys(TABLES).join('|');
const TABLE = new RegExp(String.raw`^(schema\.)?(${NAMES})$`);
/** `typeof courses` is the table; `typeof courses.$inferSelect` is a row of it. */
const TYPE_OF_TABLE = new RegExp(String.raw`\btypeof (schema\.)?(${NAMES})(?![\w.])`);
const NAME_AS_TYPE = new RegExp(`'(${Object.values(TABLES).join('|')})'`);

export function visit(node: ts.Node, see: (node: ts.Node) => void): void {
  see(node);
  node.forEachChild((child) => visit(child, see));
}

function identifiersIn(node: ts.Node): string[] {
  const found: string[] = [];
  visit(node, (part) => {
    if (ts.isIdentifier(part)) {
      found.push(part.text);
    }
  });
  return found;
}

const isTable = (node: ts.Node): boolean => TABLE.test(node.getText());

type Parts = (node: ts.Node) => readonly ts.Node[] | undefined;

/** One way an expression hands a table on: what it looks like, and where the table is in it. */
const way =
  <T extends ts.Node>(
    is: (node: ts.Node) => node is T,
    parts: (node: T) => readonly ts.Node[],
  ): Parts =>
  (node) =>
    is(node) ? parts(node) : undefined;

/** A column of a table is not a table; a member of a list of tables may be one. */
const memberOf = ({ expression }: { expression: ts.Expression }) =>
  isTable(expression) ? [] : [expression];
const wrapped = ({ expression }: { expression: ts.Expression }) => [expression];

const WAYS: readonly Parts[] = [
  way(ts.isPropertyAccessExpression, memberOf),
  way(ts.isElementAccessExpression, memberOf),
  way(ts.isConditionalExpression, ({ whenTrue, whenFalse }) => [whenTrue, whenFalse]),
  way(ts.isBinaryExpression, ({ left, right }) => [left, right]),
  way(ts.isArrayLiteralExpression, ({ elements }) => elements),
  way(ts.isObjectLiteralExpression, ({ properties }) => properties),
  way(ts.isPropertyAssignment, ({ initializer }) => [initializer]),
  way(ts.isShorthandPropertyAssignment, ({ name }) => [name]),
  way(ts.isCallExpression, ({ expression, arguments: given }) =>
    expression.getText() === 'alias' ? given.slice(0, 1) : [],
  ),
  way(ts.isAsExpression, wrapped),
  way(ts.isSatisfiesExpression, wrapped),
  way(ts.isNonNullExpression, wrapped),
  way(ts.isParenthesizedExpression, wrapped),
];

const partsOf = (node: ts.Node): readonly ts.Node[] =>
  WAYS.map((one) => one(node)).find((parts) => parts !== undefined) ?? [];

const PLAIN = new Set([ts.SyntaxKind.StringKeyword, ts.SyntaxKind.NumberKeyword]);

/** A parameter typed as text or a number is no table, whatever another of that name is. */
function isPlainValue(used: ts.Identifier): boolean {
  for (let at: ts.Node = used; !ts.isSourceFile(at); at = at.parent) {
    const own = ts.isFunctionLike(at)
      ? at.parameters.find(({ name }) => name.getText() === used.text)
      : undefined;
    if (own) {
      return own.type !== undefined && PLAIN.has(own.type.kind);
    }
  }
  return false;
}

/** Whether an expression is a table of courses, or holds one. */
export const holds = (node: ts.Node, held: ReadonlySet<string>): boolean =>
  isTable(node) ||
  (ts.isIdentifier(node) && held.has(node.text) && !isPlainValue(node)) ||
  partsOf(node).some((part) => holds(part, held));

const isTableType = (type: ts.TypeNode | undefined, held: ReadonlySet<string>): boolean =>
  type !== undefined &&
  (TYPE_OF_TABLE.test(type.getText()) ||
    NAME_AS_TYPE.test(type.getText()) ||
    identifiersIn(type).some((name) => held.has(name)));

function namesOfVariable(node: ts.VariableDeclaration, held: ReadonlySet<string>): string[] {
  const { initializer, name, type, parent } = node;
  // `const { id } = courses` takes columns out, not tables.
  const taken = initializer && !(ts.isObjectBindingPattern(name) && isTable(initializer));
  const loop = ts.isForOfStatement(parent.parent) ? parent.parent.expression : undefined;
  const isHeld =
    (taken && holds(initializer, held)) || (loop && holds(loop, held)) || isTableType(type, held);
  return isHeld ? identifiersIn(name) : [];
}

/** The parameters that are given a table where the file calls one of its own functions. */
function namesHandedOver(
  { expression, arguments: given }: ts.CallExpression,
  functions: ReadonlyMap<string, ts.SignatureDeclaration>,
  held: ReadonlySet<string>,
): string[] {
  const { parameters = [] } = functions.get(expression.getText()) ?? {};
  return parameters.flatMap((one, at) =>
    given[at] && holds(given[at], held) ? identifiersIn(one.name) : [],
  );
}

function namesGiven(
  node: ts.Node,
  functions: ReadonlyMap<string, ts.SignatureDeclaration>,
  held: ReadonlySet<string>,
): string[] {
  if (ts.isVariableDeclaration(node)) {
    return namesOfVariable(node, held);
  }
  if (ts.isParameter(node)) {
    return isTableType(node.type, held) ? identifiersIn(node.name) : [];
  }
  if (ts.isTypeAliasDeclaration(node)) {
    return isTableType(node.type, held) ? [node.name.text] : [];
  }
  return ts.isCallExpression(node) ? namesHandedOver(node, functions, held) : [];
}

function functionsOf(file: ts.SourceFile): Map<string, ts.SignatureDeclaration> {
  const functions = new Map<string, ts.SignatureDeclaration>();
  visit(file, (node) => {
    if (ts.isFunctionDeclaration(node) && node.name) {
      functions.set(node.name.text, node);
    }
    if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      ts.isArrowFunction(node.initializer)
    ) {
      functions.set(node.name.getText(), node.initializer);
    }
  });
  return functions;
}

/** Every name of the file that stands for a table of courses, however many steps away. */
export function heldIn(file: ts.SourceFile): Set<string> {
  const functions = functionsOf(file);
  const held = new Set<string>();
  let before = -1;
  while (held.size > before) {
    before = held.size;
    visit(file, (node) => namesGiven(node, functions, held).forEach((name) => held.add(name)));
  }
  return held;
}
