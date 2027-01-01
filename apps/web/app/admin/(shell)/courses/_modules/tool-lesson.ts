import { cutText, LtiInput, MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { isTooLongAddress } from '../_form/course-form';
import { FIELD_ERRORS } from '../_form/form-copy';
import { CHANGE_COPY } from '../_tool/change-copy';
import { itemOf, oneLine, type DraftItem } from './draft';
import { ITEM_ERRORS } from './editor-copy';
import { isUnseen } from './item-form';
import { checkOpening, openingError, openingValues, type OpeningValues } from './opening';

/** What is typed about a lesson that opens an outside tool. */
export interface ToolValues {
  optional?: boolean;
  opens?: OpeningValues;
  choiceId?: string;
  toolId: string | null;
  assessment?: boolean;
  skillIds?: string[];
  title: string;
  /** Empty: the tool's own start page. */
  url: string;
}

export interface ToolErrors {
  tool?: true;
  title?: string;
  url?: string;
  opens?: string;
}

export type ToolCheck = { ok: true; item: DraftItem } | { ok: false; errors: ToolErrors };

export const EMPTY_TOOL: ToolValues = { toolId: null, title: '', url: '' };

export const toolValuesOf = ({ title, content, optional, opens }: DraftItem): ToolValues =>
  content.kind === 'lti'
    ? {
        toolId: content.toolId,
        ...(optional && { optional }),
        ...(opens && { opens: openingValues(opens) }),
        ...(content.choiceId && { choiceId: content.choiceId }),
        title,
        url: content.url,
        ...(content.activity === 'assessment' && { assessment: true, skillIds: content.skillIds }),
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

function assessmentOf({ assessment, skillIds }: ToolValues) {
  return assessment ? { activity: 'assessment', ...(skillIds?.length && { skillIds }) } : {};
}

const readTool = (values: ToolValues, url: string) =>
  LtiInput.safeParse({
    kind: 'lti',
    toolId: values.toolId,
    ...(values.choiceId && { choiceId: values.choiceId }),
    url: url || undefined,
    ...assessmentOf(values),
  });

const openingIn = ({ opens = openingValues(null) }: ToolValues, was: DraftItem | null) =>
  checkOpening(opens, was?.opens);

/** The lesson as typed: a new one, or what it becomes. */
export function checkTool({ values, tool, was, key }: ToCheck): ToolCheck {
  const url = values.url.trim();
  const read = readTool(values, url);
  if (!read.success) {
    return { ok: false, errors: errorsOf(read.error.issues) };
  }
  const title = nameOfTool(values, tool) || (was?.title ?? '');
  if (isUnseen(title, was)) {
    return { ok: false, errors: { title: ITEM_ERRORS.title } };
  }
  const opening = openingIn(values, was);
  if (!opening.ok) {
    return { ok: false, errors: openingError(opening) };
  }
  const content = { ...read.data, url };
  const typed = {
    optional: values.optional,
    opens: opening.opens,
    title,
    description: was?.description ?? null,
    content,
  };
  return { ok: true, item: itemOf(was, typed, key) };
}
