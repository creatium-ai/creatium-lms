import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// Run the app's handlers with native views replaced by plain objects.
export function load(name, modules) {
  const source = readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');
  const compilerOptions = { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX };
  const { outputText } = ts.transpileModule(source, { compilerOptions });
  const exports = {};
  const require = (id) => modules[id] ?? {};
  runInNewContext(outputText, {
    process: { env: {} },
    exports,
    require,
    URL,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  });
  return exports;
}
