import { z } from 'zod';

/** Whether coaches remember the learner's earlier sessions. */
export const CoachMemory = z.object({
  /** False where the company or the install has it off: there is then nothing to switch. */
  available: z.boolean(),
  /** The learner's own switch. On until they turn it off. */
  isOn: z.boolean(),
});
export type CoachMemory = z.infer<typeof CoachMemory>;

export const CoachMemoryBody = z.strictObject({ isOn: z.boolean() });
export type CoachMemoryBody = z.infer<typeof CoachMemoryBody>;
