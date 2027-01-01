import { type H5pStatement, valuesOf } from './results.js';

/** The part of a SCORM 1.2 API that is used here. */
export interface LmsApi {
  LMSInitialize: (empty: '') => string;
  LMSGetValue: (element: string) => string;
  LMSSetValue: (element: string, value: string) => string;
  LMSCommit: (empty: '') => string;
}

export interface Keeping {
  /** Takes in what the content said. */
  hear: (statement: H5pStatement) => void;
  /** Saves the time so far. */
  saveTime: () => void;
}

const STATUS = 'cmi.core.lesson_status';
const SECOND = 1000;
const MINUTE = 60;

const twoDigits = (value: number): string => String(value).padStart(2, '0');

/** As SCORM 1.2 writes a length of time: HHHH:MM:SS. */
function timeText(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / SECOND));
  const minutes = Math.floor(seconds / MINUTE);
  const hours = Math.floor(minutes / MINUTE);
  return [hours, minutes % MINUTE, seconds % MINUTE].map(twoDigits).join(':');
}

/** Tells the LMS how H5P content goes, as a SCORM 1.2 lesson would. */
export function keepResults(api: LmsApi, now: () => number): Keeping {
  const start = now();
  api.LMSInitialize('');
  // One that was done before stays done when it is opened again.
  if (api.LMSGetValue(STATUS) === 'not attempted') {
    api.LMSSetValue(STATUS, 'incomplete');
  }
  const saveTime = () => {
    api.LMSSetValue('cmi.core.session_time', timeText(now() - start));
    api.LMSCommit('');
  };
  return {
    hear(statement) {
      const values = valuesOf(statement);
      if (values) {
        values.forEach(([element, value]) => api.LMSSetValue(element, value));
        saveTime();
      }
    },
    saveTime,
  };
}
