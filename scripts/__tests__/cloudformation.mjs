import { createRequire } from 'node:module';
import { URL } from 'node:url';

const { parse } = createRequire(new URL('../../apps/web/package.json', import.meta.url))('yaml');

const SHORT = [
  'Ref',
  'Sub',
  'If',
  'Equals',
  'Not',
  'Select',
  'Split',
  'GetAZs',
  'GetAtt',
  'FindInMap',
];
const nameOf = (short) => (short === 'Ref' ? short : `Fn::${short}`);
const customTags = SHORT.flatMap((short) =>
  [undefined, 'seq', 'map'].map((collection) => ({
    tag: `!${short}`,
    collection,
    resolve: (value) => ({ [nameOf(short)]: collection ? value.toJSON() : value }),
  })),
);

/** Reads a template, with `!Ref x` as `{ Ref: 'x' }` like CloudFormation itself. */
export const read = (text) => parse(text, { customTags });

/**
 * Works out a part of a template as CloudFormation does. `names` has what `!Ref` and `!GetAtt` give,
 * such as `Plan` or `Subnet.AvailabilityZone`.
 */
export function evaluate(template, part, names) {
  const known = (name) => {
    if (!(name in names)) {
      throw new Error(`The test has no value for ${name}`);
    }
    return names[name];
  };
  const functions = {
    Ref: known,
    'Fn::GetAtt': known,
    'Fn::Base64': (text) => text,
    'Fn::Equals': ([a, b]) => a === b,
    'Fn::Not': ([value]) => !value,
    'Fn::Select': ([index, list]) => list[index],
    'Fn::Split': ([by, text]) => text.split(by),
    'Fn::FindInMap': ([map, first, second]) => template.Mappings[map][first][second],
    'Fn::Sub': (given) => {
      const [text, own] = typeof given === 'string' ? [given, {}] : given;
      return text.replace(/\$\{([\w.:]+)\}/g, (_, name) => own[name] ?? known(name));
    },
  };
  const value = (node) => {
    if (Array.isArray(node)) {
      return node.map(value);
    }
    if (node === null || typeof node !== 'object') {
      return node;
    }
    const [name] = Object.keys(node);
    if (name === 'Fn::If') {
      const [condition, yes, no] = node[name];
      return value(value(template.Conditions[condition]) ? yes : no);
    }
    if (name in functions) {
      return functions[name](value(node[name]));
    }
    return Object.fromEntries(Object.entries(node).map(([key, child]) => [key, value(child)]));
  };
  return value(part);
}
