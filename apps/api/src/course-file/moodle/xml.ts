import { parseXml } from '@open-lms/standards';
import { refusedFile } from '../refused.js';
import { type Archive } from './archive.js';

type Parsed = Extract<ReturnType<typeof parseXml>, { ok: true }>;
export type Element = Parsed['root'];

const MIB = 1024 ** 2;
/** Of one file. The list of a few thousand files fits. */
const MAX_BYTES = 4 * MIB;
/** Of all files together that are read for one course. */
const MAX_ALL_BYTES = 32 * MIB;
const MAX_DEPTH = 32;
/** How Moodle writes that there is no value. */
const NOTHING = '$@NULL@$';

/** Reads the XML of one backup, and keeps count of it. Entities and document types are refused. */
export class XmlReader {
  private left = MAX_ALL_BYTES;

  constructor(private readonly archive: Archive) {}

  async read(name: string): Promise<Element> {
    this.left -= this.archive.sizeOf(name);
    if (this.left < 0) {
      throw refusedFile('The backup describes more than one course can have', name);
    }
    const bytes = await this.archive.read(name, MAX_BYTES);
    const parsed = parseXml(textOf(bytes, name), { maxLength: MAX_BYTES, maxDepth: MAX_DEPTH });
    if (!parsed.ok) {
      throw refusedFile(parsed.message, name);
    }
    return parsed.root;
  }

  /** Whether the backup has it, and it is more than is ever read of one file. */
  isTooLong(name: string): boolean {
    return this.archive.has(name) && this.archive.sizeOf(name) > MAX_BYTES;
  }

  /** Undefined when the backup does not have it. */
  async find(name: string): Promise<Element | undefined> {
    return this.archive.has(name) ? this.read(name) : undefined;
  }
}

function textOf(bytes: Buffer, name: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw refusedFile('This file in the backup is not text', name);
  }
}

/** The first element at this path. */
export const at = (element: Element | undefined, ...path: string[]): Element | undefined =>
  path.reduce<Element | undefined>(
    (found, name) => found?.children.find((one) => one.name === name),
    element,
  );

/** All elements of this name in the one at the path. */
export const allAt = (element: Element | undefined, name: string, ...path: string[]): Element[] =>
  at(element, ...path)?.children.filter((one) => one.name === name) ?? [];

/** The text at this path. Empty when there is none. */
export function textAt(element: Element | undefined, ...path: string[]): string {
  const text = at(element, ...path)?.text ?? '';
  return text === NOTHING ? '' : text;
}
