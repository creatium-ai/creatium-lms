/** Leaves for another page, whole: nothing of the LMS that was open may stay in the tab. */
export const leaveFor = (address: string): void => window.location.assign(address);

/** Reads this page again, for the LMS that is open now. */
export const reloadPage = (): void => window.location.reload();

/** As `leaveFor`, and the browser's own Back does not lead here again. */
export const leaveForGood = (address: string): void => window.location.replace(address);
