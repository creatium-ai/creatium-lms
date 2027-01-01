import { z } from 'zod';
import { manyLines, NO_CONTROL, oneLine } from './courses/course.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';

const id = z.guid();
const time = z.string();
const nextCursor = z.string().nullable();
export const MAX_MESSAGE = 2000;

/** Plain text. A link in it is only text, too: the page makes it one. */
export const MessageText = z
  .string()
  .trim()
  .min(1)
  .max(MAX_MESSAGE)
  .refine(manyLines, NO_CONTROL)
  .refine(canBeSeen, NOT_SEEN);

/** `id` is made by the sender, so sending again after a lost answer adds nothing. */
export const SendMessageBody = z.strictObject({
  id: id.toLowerCase(),
  personId: id.toLowerCase(),
  text: MessageText,
});
export type SendMessageBody = z.infer<typeof SendMessageBody>;
export const SentMessage = z.object({ id, conversationId: id, text: z.string(), at: time });
export type SentMessage = z.infer<typeof SentMessage>;

export const MessagesQuery = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).max(512).optional(),
});
export type MessagesQuery = z.infer<typeof MessagesQuery>;
export const ConversationParams = z.object({ id });
export const MessageParams = ConversationParams.extend({ messageId: id });

/** Never an email address. Null for somebody without a name. */
export const MessagePerson = z.object({ id, name: z.string().nullable() });
export type MessagePerson = z.infer<typeof MessagePerson>;

export const Conversation = z.object({
  id,
  person: MessagePerson,
  /** The beginning of the newest message. Null when that one was deleted. */
  text: z.string().nullable(),
  mine: z.boolean(),
  at: time,
  unread: z.boolean(),
});
export type Conversation = z.infer<typeof Conversation>;
export const Conversations = z.object({
  /** I turned messages off for myself. */
  off: z.boolean(),
  items: z.array(Conversation),
  nextCursor,
});
export type Conversations = z.infer<typeof Conversations>;

export const Message = z.object({
  id,
  mine: z.boolean(),
  /** Null once its sender deleted it. */
  text: z.string().nullable(),
  at: time,
});
export type Message = z.infer<typeof Message>;
/** The newest message first. */
export const ConversationMessages = z.object({
  person: MessagePerson,
  /** False for every reason at once. It never says that the other one blocked me. */
  canWrite: z.boolean(),
  blocked: z.boolean(),
  items: z.array(Message),
  nextCursor,
});
export type ConversationMessages = z.infer<typeof ConversationMessages>;

export const MyMessagesBody = z.strictObject({ on: z.boolean() });
export const ReadMessagesBody = z.strictObject({ messageId: id });
export const BlockPersonBody = z.strictObject({ blocked: z.boolean() });

/** Where I can look for somebody to write to: my courses, and my team. */
export const MessagePlaces = z.object({
  courses: z.array(z.object({ id, title: z.string() })),
  team: z.boolean(),
});
export type MessagePlaces = z.infer<typeof MessagePlaces>;
export const MessagePeopleQuery = z.strictObject({
  /** Left out: my team. */
  courseId: id.optional(),
  search: z.string().trim().min(1).max(100).refine(oneLine, NO_CONTROL).optional(),
});
export const MessagePeople = z.object({
  /** `leads`: runs the course, or manages my team. */
  items: z.array(MessagePerson.extend({ leads: z.boolean() })),
  /** There are more than these. A name finds them. */
  more: z.boolean(),
});
export type MessagePeople = z.infer<typeof MessagePeople>;
/** Somebody I can write to. Null: we have not written yet. */
export const WritablePerson = MessagePerson.extend({ conversationId: id.nullable() });
export type WritablePerson = z.infer<typeof WritablePerson>;

export const MessageSettingsBody = z.strictObject({
  enabled: z.boolean(),
  version: z.int().nonnegative(),
});
export const MessageSettings = z.object({
  enabled: z.boolean(),
  version: z.int().nonnegative(),
  /** Reported messages that wait for an admin. */
  reports: z.int().nonnegative(),
});
export type MessageSettings = z.infer<typeof MessageSettings>;

export const MessageReportParams = z.object({ id });
export const MessageReport = z.object({
  id,
  reporter: MessagePerson,
  /** Who wrote the reported message, which is the last line. */
  about: MessagePerson,
  at: time,
  lines: z.array(z.object({ byReporter: z.boolean(), text: z.string(), at: time })),
});
export type MessageReport = z.infer<typeof MessageReport>;
/** The oldest first, at most fifty. Closing one makes room for the next. */
export const MessageReports = z.object({ items: z.array(MessageReport) });
export type MessageReports = z.infer<typeof MessageReports>;
