import type { CourseModules } from '../../../../_api/course-shape';
import type { Failure } from '../_actions/outcome';
import type { FieldErrors } from '../_form/course-form';
import type { TheirChanges } from '../_form/their-changes';
import type { Clashes } from '../_modules/merge';

export type SavePart = 'creation' | 'details' | 'lessons' | 'picture';

export type CourseEnd =
  | { kind: 'saved'; id: string; modules: CourseModules | null }
  | { kind: 'invalid'; errors: FieldErrors }
  /** Someone else changed the course in between. Nothing of this side is lost, or saved yet. */
  | { kind: 'merged'; clashes: Clashes }
  /** The course of an earlier try was changed by somebody else: it is shown, and not saved. */
  | { kind: 'met'; theirs: TheirChanges; published?: true }
  /** `part`: the step whose work was refused. */
  | {
      kind: 'refused';
      failure: Failure;
      part: SavePart;
      /** The lessons whose files went with the course that is gone, by name. */
      lost?: readonly string[];
    };
