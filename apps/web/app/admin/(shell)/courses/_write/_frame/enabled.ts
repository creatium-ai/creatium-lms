/** Opt into the lesson editor preview at build time. */
export const frameEnabled = (): boolean => process.env.NEXT_PUBLIC_LMS_EDITOR_FRAME === 'true';
