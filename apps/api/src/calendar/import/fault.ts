import { type CalendarFileProblem } from '@open-lms/contracts';
import { ApiError } from '../../errors.js';

/** Nothing of the file can come in. Never quotes it. */
export const fileFault = (path: CalendarFileProblem, message: string): ApiError =>
  new ApiError('validation_failed', 'The file cannot be used', [{ path, message }]);

const MOST_STEPS = 2_000_000;

/** What a file may cost to read. Few lines can ask for very many days. */
export class Budget {
  private left = MOST_STEPS;

  get spent(): number {
    return MOST_STEPS - this.left;
  }

  spend(steps: number): void {
    this.left -= steps;
    if (this.left < 0) {
      throw fileFault('file.too_much', 'There is too much in the file');
    }
  }
}
