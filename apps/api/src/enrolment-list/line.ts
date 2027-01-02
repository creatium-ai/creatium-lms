import {
  type EnrolmentListCheckResponse,
  type EnrolmentListColumn,
  type EnrolmentListReason,
} from '@open-lms/contracts';
import { type TypedLine } from '../assign-file/lines.js';

/** One person and one course, and whether the other system adds or removes them. */
export interface ListLine extends TypedLine<EnrolmentListColumn> {
  change: 'add' | 'remove';
  /** Why it cannot be used, when the file alone tells. */
  reason?: EnrolmentListReason;
}

export type ListFile = Pick<
  EnrolmentListCheckResponse,
  'format' | 'encoding' | 'ignoredColumns'
> & {
  separator: string;
  lines: ListLine[];
};
