/** Leaves for another page, whole: nothing of the LMS that was open may stay in the tab. */
export const leaveFor = (address: string): void => window.location.assign(address);

/** The same, and the browser's own Back does not lead here again. */
export const leaveForGood = (address: string): void => window.location.replace(address);
