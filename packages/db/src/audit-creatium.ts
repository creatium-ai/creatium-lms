/** The Creatium key records say only that it changed, never a value. */
export interface CreatiumAudit {
  'creatium.key_saved': Record<string, never>;
  'creatium.key_removed': Record<string, never>;
  /** A course was asked for, which spends the organisation's tokens at Creatium. */
  'creatium.course_asked': Record<string, never>;
}

const none = (): Record<string, never> => ({});

export const CREATIUM_DETAILS = {
  'creatium.key_saved': none,
  'creatium.key_removed': none,
  'creatium.course_asked': none,
};

// The organisation has one key, so the record is about the organisation.
const TARGET = 'organisation';
export const CREATIUM_TARGETS: Record<keyof CreatiumAudit, string> = {
  'creatium.key_saved': TARGET,
  'creatium.key_removed': TARGET,
  'creatium.course_asked': TARGET,
};
