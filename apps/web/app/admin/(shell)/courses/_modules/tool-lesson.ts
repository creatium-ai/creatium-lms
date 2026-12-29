import { cutText, LtiInput, MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { isTooLongAddress } from '../_form/course-form';
import { FIELD_ERRORS } from '../_form/form-copy';
import { CHANGE_COPY } from '../_tool/change-copy';
import { changedTo, oneLine, type DraftItem } from './draft';
import { ITEM_ERRORS } from './editor-copy';
import { isUnseen } from './item-form';

/** What is typed about a lesson that opens an outside tool. */
export interface ToolValues {
  choiceId?: string;
  toolId: string | null;
  title: string;
  /** Empty: the tool's own start page. */
  url: string;
}

export interface ToolErrors {
  tool?: true;
  title?: string;
  url?: string;
}

export type ToolCheck = { ok: true; item: DraftItem } | { ok: false; errors: ToolErrors };

export const EMPTY_TOOL: ToolValues = { toolId: null, title: '', url: '' };

export const toolValuesOf = ({ title, content }: DraftItem): ToolValues =>
  content.kind === 'lti'
    ? {
        toolId: content.toolId,
        ...(content.choiceId && { choiceId: content.choiceId }),
        title,
        url: content.url,
      }
    : { ...EMPTY_TOOL, title };

/** What learners see: what was typed, else what the tool is called. */
export const nameOfTool = ({ title }: ToolValues, tool = ''): string =>
  cutText(oneLine(title) || tool, MAX_TITLE_LENGTH);

export interface ToCheck {
  values: ToolValues;
  /** What the chosen tool is called. */
  tool?: string;
  /** The lesson as it was, or null for a new one. */
  was: DraftItem | null;
  key: string;
}

function errorsOf(issues: LtiIssues): ToolErrors {
  const isAbout = (field: string) => issues.some(({ path }) => path[0] === field);
  const urlError = issues.some(isTooLongAddress) ? FIELD_ERRORS.urlTooLong : CHANGE_COPY.urlWrong;
  return {
    ...(isAbout('toolId') ? { tool: true } : {}),
    ...(isAbout('url') ? { url: urlError } : {}),
  };
}
type LtiIssues = NonNullable<ReturnType<typeof LtiInput.safeParse>['error']>['issues'];

const contentOf = ({ toolId, choiceId }: { toolId: string; choiceId?: string }, url: string) =>
  ({ kind: 'lti', toolId, ...(choiceId && { choiceId }), url }) as const;

/** The lesson as typed: a new one, or what it becomes. */
export function checkTool({ values, tool, was, key }: ToCheck): ToolCheck {
  const url = values.url.trim();
  const read = LtiInput.safeParse({
    kind: 'lti',
    toolId: values.toolId,
    choiceId: values.choiceId,
    url: url || undefined,
  });
  if (!read.success) {
    return { ok: false, errors: errorsOf(read.error.issues) };
  }
  const title = nameOfTool(values, tool) || (was?.title ?? '');
  if (isUnseen(title, was)) {
    return { ok: false, errors: { title: ITEM_ERRORS.title } };
  }
  const content = contentOf(read.data, url);
  const typed = { title, description: was?.description ?? null, content };
  return {
    ok: true,
    item: was ? changedTo(was, typed) : { key, id: null, started: false, ...typed },
  };
}
