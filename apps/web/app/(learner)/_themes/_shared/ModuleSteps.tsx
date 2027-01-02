import { ChevronLeftIcon, ChevronRightIcon } from '@open-lms/maker-ui';
import { useRef, useState, type JSX, type RefObject } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import { nextItemOf, type Course, type CourseItem, type CourseModule } from '../../_learning/model';
import styles from './module-steps.module.css';

interface OneModule {
  /** Which module is shown, from 0. */
  at: number;
  /** Around the module, whose title takes the focus when another one comes. */
  place: RefObject<HTMLDivElement | null>;
  goTo: (at: number) => void;
}

/**
 * Where a learner goes on: the module with the next lesson. While that is still closed, the first
 * one with something left to do. A finished course starts at the beginning.
 */
function startOf(course: Course): number {
  const next = nextItemOf(course);
  const holds = (test: (item: CourseItem) => boolean): number =>
    course.modules.findIndex(({ items }) => items.some(test));
  const places = [
    holds((item) => item.id === next?.id),
    holds((item) => !item.done && !item.optional),
  ];
  return places.find((at) => at >= 0) ?? 0;
}

/** One module at a time. Leaving it and coming back starts again where the learner goes on. */
export function useOneModule(course: Course): OneModule {
  const { modules } = course;
  const [at, setAt] = useState(() => startOf(course));
  const place = useRef<HTMLDivElement>(null);
  const goTo = (to: number): void => {
    setAt(to);
    place.current?.querySelector('h3')?.focus();
  };
  // The author can have taken modules out since.
  return { at: Math.min(at, Math.max(0, modules.length - 1)), place, goTo };
}

interface ModuleStepsProps extends Pick<OneModule, 'at' | 'goTo'> {
  modules: readonly CourseModule[];
}

/** Where this module is among the others, and the way to the ones beside it. */
export function ModuleSteps({ at, goTo, modules }: ModuleStepsProps): JSX.Element | null {
  const before = modules[at - 1];
  const after = modules[at + 1];
  return modules.length < 2 ? null : (
    <nav className={styles.steps} aria-label="Modules">
      {before && (
        <button type="button" onClick={() => goTo(at - 1)}>
          <ChevronLeftIcon size={18} />
          <span>
            <VisuallyHidden>Previous module: </VisuallyHidden>
            {before.title}
          </span>
        </button>
      )}
      <p role="status">
        Module {at + 1} of {modules.length}
      </p>
      {after && (
        <button type="button" data-after onClick={() => goTo(at + 1)}>
          <span>
            <VisuallyHidden>Next module: </VisuallyHidden>
            {after.title}
          </span>
          <ChevronRightIcon size={18} />
        </button>
      )}
    </nav>
  );
}
