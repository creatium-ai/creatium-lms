import { z } from 'zod';
import { FinishSignInBody } from './connectors.js';

/** Where a file can be copied from: by an author for a course, or by a learner for their work. */
export const CloudProvider = z.enum(['google_drive', 'onedrive']);
export type CloudProvider = z.infer<typeof CloudProvider>;

/** Begins the `state` of a sign-in for one file, so the return page knows it from the others. */
export const CLOUD_FILE_STATE = 'file-';

export const CloudFileSources = z.object({
  items: z.array(
    z.object({
      provider: CloudProvider,
      name: z.string(),
      /** The LMS shows the files. Otherwise the person picks one at the provider. */
      listed: z.boolean(),
    }),
  ),
});
export type CloudFileSources = z.infer<typeof CloudFileSources>;

/** What the provider added to the return address. */
export const OpenCloudFilesBody = FinishSignInBody;
export type OpenCloudFilesBody = FinishSignInBody;

/** Stands for the sign-in, for ten minutes at most and one copied file. */
const Ticket = z.string().min(1).max(200);
export const CloudFilesOpened = z.object({ ticket: Ticket });
export type CloudFilesOpened = z.infer<typeof CloudFilesOpened>;

const FileId = z.string().min(1).max(200);
export const ListCloudFilesBody = z.strictObject({
  ticket: Ticket,
  /** Left out, the top of the drive. */
  folderId: FileId.optional(),
  /** The `next` of the last answer. */
  next: z.string().min(1).max(2000).optional(),
});
export type ListCloudFilesBody = z.infer<typeof ListCloudFilesBody>;

export const CloudFileEntry = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['folder', 'file']),
  /** Null for a folder. */
  byteSize: z.int().nonnegative().nullable(),
  /** The file is within what this LMS takes. Always true for a folder. */
  fits: z.boolean(),
});
export type CloudFileEntry = z.infer<typeof CloudFileEntry>;

export const CloudFileList = z.object({
  items: z.array(CloudFileEntry),
  /** Sent back for more of the same folder. Null at its end. */
  next: z.string().nullable(),
});
export type CloudFileList = z.infer<typeof CloudFileList>;

/** Ends a pick before its copy: by its ticket, or by the `state` while there is none yet. */
export const CloseCloudFilesBody = z.strictObject({ ticket: Ticket });
export type CloseCloudFilesBody = z.infer<typeof CloseCloudFilesBody>;

export const CopyCloudFileBody = z.strictObject({ ticket: Ticket, fileId: FileId });
export type CopyCloudFileBody = z.infer<typeof CopyCloudFileBody>;

/** Why a file was not copied, as the `path` of a detail. */
export const CLOUD_FILE_PROBLEMS = [
  /** Too old, used already, or somebody else's. */
  'sign_in_over',
  'access_not_given',
  /** Only an admin can fix the app of the company. */
  'app_not_working',
  /** It is gone, no file, or may not be read. */
  'file_not_there',
] as const;
export type CloudFileProblem = (typeof CLOUD_FILE_PROBLEMS)[number];
