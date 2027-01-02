import { type PersonalProvider, type ProviderApp } from './types.js';

/** A file as its provider describes it. What it really is, only its bytes say. */
export interface CloudFile {
  id: string;
  name: string;
  /** Null for a document of the provider's own editor: it is a file only once it is made one. */
  byteSize: number | null;
}

export interface CloudEntry {
  id: string;
  name: string;
  kind: 'folder' | 'file';
  /** Null for a folder. */
  byteSize: number | null;
}

export interface CloudPage {
  entries: CloudEntry[];
  /** Gives the next part of a long folder. */
  next?: string;
}

export interface CloudPlace {
  /** Left out, the top of the drive. */
  folderId?: string;
  next?: string;
}

/**
 * Where a person picks one file to copy. Each pick is a sign-in of its own, apart from the account
 * they may have connected, with a token that works for about an hour and is never renewed.
 */
export interface CloudFileSource {
  /** Apart from the provider's own id, so that this never replaces a sign-in to connect. */
  readonly id: string;
  /** The provider whose app is used. */
  readonly provider: string;
  readonly name: string;
  signInUrl: PersonalProvider['signInUrl'];
  /** Trades what the browser came back with for a token to read the picked file with. */
  finish(
    app: ProviderApp,
    answer: Parameters<PersonalProvider['finish']>[1],
    signal: AbortSignal,
  ): Promise<string>;
  /** What is in a folder. Left out where the person picks at the provider itself. */
  list?(token: string, place: CloudPlace, signal: AbortSignal): Promise<CloudPage>;
  /** Undefined for something that is no file, or that can no longer be read. */
  find(token: string, fileId: string, signal: AbortSignal): Promise<CloudFile | undefined>;
  /** The bytes of it as they arrive. */
  open(token: string, fileId: string, signal: AbortSignal): Promise<ReadableStream<Uint8Array>>;
  /** The same of a file without a size, as a PDF. Left out where there are none. */
  openAsPdf?(
    token: string,
    fileId: string,
    signal: AbortSignal,
  ): Promise<ReadableStream<Uint8Array>>;
}
