/**
 * The English texts as they were before the first area moved over, written down once. Whoever
 * changes an English text on purpose changes it here too.
 */
export const ENGLISH_BEFORE = {
  entry: {
    title: 'Welcome back',
    lead: 'Courses, people and results in one place',
    learnerLead: 'Your courses and practice in one place',
    signIn: 'Sign in',
    next: 'Continue',
    email: 'Work email',
    codeEmail: 'Enter your email and we’ll send a code.',
    sendCode: 'Send code',
    usePassword: 'Use your password',
    placeholder: 'you@company.com',
    emailWrong: 'This is not an email address. Check it and try again.',
    or: 'or',
    google: 'Google',
    sso: 'SSO',
    noAccount: 'Don’t have an account?',
    signUp: 'Sign up',
    phoneNoAccount: 'Setting up for the first time?',
    phoneSignUp: 'Start setup',
    learnerNoAccount: 'No account yet? Ask your administrator.',
    signUpTitle: 'Set up your LMS',
    signUpBody:
      'Whoever installed this LMS has the first admin account. Sign in with it to name your organization and choose how people get in.',
    startSetup: 'Start setup',
    invited: 'Joining a team that is already here? Ask your administrator for an invite.',
    haveAccount: 'Already have an account?',
  },
  google: {
    button: 'Continue with Google',
    back: 'Go back',
    problems: {
      no_account: {
        title: 'No account yet',
        lead: 'Nobody here has that Google email. Ask your administrator for an invite.',
      },
      refused: {
        title: 'Google does not work here',
        lead: 'Sign in another way, or ask your administrator.',
      },
      use_email: {
        title: 'Use your email instead',
        lead: 'We need to send a code to this address.',
      },
      other_email: {
        title: 'This invite is for another email',
        lead: 'Choose the Google account that was invited.',
      },
      unavailable: {
        title: 'Google sign-in is not available',
        lead: 'Try again in a moment, or use your email.',
      },
      wait: {
        title: 'Too many tries',
        lead: 'Wait a few minutes, then try again.',
      },
      failed: {
        title: 'That did not work',
        lead: 'Please try again.',
      },
    },
  },
  message: {
    tryAgain: 'Try again',
    checking: 'Checking again.',
    stillFails: 'That did not work. You can try again.',
    reload: 'Reload this page',
    signIn: 'Sign in',
    signOut: 'Sign out',
    toMyLearning: 'Go to my learning',
    toSignIn: 'Go to sign in',
    toHome: 'Go to Home',
    backTo: 'Back to Sales',
    myCourses: 'My courses',
    reference: 'Reference',
    copyReference: 'Copy reference',
    withReference:
      'Try again. If it keeps happening, give this reference to support so they can find what happened.',
    adminOf: 'Creatium LMS admin',
    peopleLimit: 'This LMS has a limit of 5 people. Ask the person who runs this LMS.',
    noPage: 'Page not found',
    noAdminPage: {
      heading: 'This page does not exist',
      title: 'Nothing lives at this address',
      body: 'The link may be old or mistyped. The menu shows everything you can open.',
    },
  },
  adminStates: {
    signed_out: {
      title: 'You are signed out',
      body: 'Sign in to open the admin area.',
    },
    not_registered: {
      title: 'You are not on the list yet',
      body: 'You signed in, but nobody has added you to this organization. Ask an administrator to add you, then sign in again.',
    },
    email_not_verified: {
      title: 'Confirm your email address first',
      body: 'Your sign-in worked, but your email address is not confirmed yet. Confirm it with the email from the sign-in page, then try again.',
    },
    company_closed: {
      title: 'This LMS is closed.',
      body: 'Ask the person who runs it.',
    },
    company_changed: {
      title: 'You opened another LMS',
      body: 'This page belongs to the one you had open before. Nothing was changed.',
    },
    company_people_limit: {
      title: 'This LMS has reached its people limit',
      body: 'Ask the person who runs this LMS.',
    },
    deactivated: {
      title: 'Your account is turned off',
      body: 'An administrator has deactivated your account, so you cannot use the admin area. Ask them to turn it back on if this is a mistake.',
    },
    no_admin_access: {
      title: 'You do not have admin access',
      body: 'Your account can learn here, and an administrator can give it a role.',
    },
    admin_needs_code: {
      title: 'Your role needs a one-time code',
      body: 'Have you just set up a one-time code? Sign out, then sign in again with a new code. Otherwise one-time codes are not turned on for your role yet. Ask whoever runs sign-in here to turn them on.',
    },
    school_admin_needs_code: {
      title: 'Your role needs a one-time code',
      body: 'You signed in through your school or company, so someone has to check your one-time code first. Ask whoever runs sign-in here. They look at your device with you, then turn the code on for your role. If they already have, sign out, then sign in again with a new code.',
    },
    auth_unavailable: {
      title: 'The sign-in server is not answering',
      body: 'We could not check who you are just now. Nothing is lost. Wait a minute, then try again.',
    },
    unreachable: {
      title: 'We could not reach the server',
      body: 'The admin area could not load. Check your connection, then try again.',
    },
    error: {
      title: 'Something went wrong',
      body: 'Try again. If it keeps happening, tell support what you were doing and when.',
    },
    not_configured: {
      title: 'The admin area is not set up yet',
      body: 'This server is missing a setting it needs to reach the rest of the system. Give this reference to whoever runs it: the server log names the setting.',
    },
  },
  learnerStates: {
    signed_out: {
      title: 'You are signed out',
      body: 'Sign in to open your courses.',
    },
    not_registered: {
      title: 'You are not on the list yet',
      body: 'You signed in, but nobody has added you to this organization. Ask an administrator to add you, then sign in again.',
    },
    email_not_verified: {
      title: 'Confirm your email address first',
      body: 'Your sign-in worked, but your email address is not confirmed yet. Confirm it with the email from the sign-in page, then try again.',
    },
    company_closed: {
      title: 'This LMS is closed.',
      body: 'Ask the person who runs it.',
    },
    company_changed: {
      title: 'You opened another LMS',
      body: 'This page belongs to the one you had open before. Nothing was changed.',
    },
    company_people_limit: {
      title: 'This LMS has reached its people limit',
      body: 'Ask the person who runs this LMS.',
    },
    deactivated: {
      title: 'Your account is turned off',
      body: 'An administrator has deactivated your account, so you cannot open your courses. Ask them to turn it back on if this is a mistake.',
    },
    auth_unavailable: {
      title: 'The sign-in server is not answering',
      body: 'We could not check who you are just now. Nothing is lost. Wait a minute, then try again.',
    },
    unreachable: {
      title: 'We could not reach the server',
      body: 'Your courses could not load. Check your connection, then try again.',
    },
    error: {
      title: 'Something went wrong',
      body: 'Try again. If it keeps happening, tell support what you were doing and when.',
    },
    not_configured: {
      title: 'Your courses are not set up yet',
      body: 'This server is missing a setting it needs to reach the rest of the system. Give this reference to whoever runs it: the server log names the setting.',
    },
    page_not_found: {
      title: 'This page does not exist',
      body: 'The link may be old or mistyped. My courses lists every course you can open.',
    },
    address_not_found: {
      title: 'This page does not exist',
      body: 'No LMS has this address. Check the spelling, or ask the person who gave it to you.',
    },
    course_not_found: {
      title: 'This course does not exist',
      body: 'The link may be old or mistyped. My courses lists every course you can open.',
    },
    item_not_found: {
      title: 'This lesson is not in the course',
      body: 'It may have been taken out, or the link may be old. Anything you did in it is saved.',
    },
    not_enrolled: {
      title: 'You are not enrolled in this course',
      body: 'Ask the person who runs your courses if you should be.',
    },
    course_unavailable: {
      title: 'This course is not available right now',
      body: 'It has been taken offline. Anything you did in it is saved.',
    },
    access_ended: {
      title: 'This course has closed for you',
      body: 'Your access ended. What you did before then is saved.',
    },
    unenrolled_midway: {
      title: 'You are no longer enrolled in this course',
      body: 'Your enrollment was removed while you were here. Your progress so far is saved.',
    },
    unpublished_midway: {
      title: 'This course is not available right now',
      body: 'It was taken offline while you were here. Your progress so far is saved.',
    },
    signed_out_midway: {
      title: 'You are signed out',
      body: 'Your sign-in ended while you were here. Your progress up to the last save is kept. Sign in again to carry on.',
    },
    error_midway: {
      title: 'Something went wrong',
      body: 'Your progress up to the last save is kept. Try again. If it keeps happening, tell support what you were doing and when.',
    },
    sign_in_failed: {
      title: 'Sign-in did not finish',
      body: 'It may have taken too long, or been opened in another tab. Sign in again. If it keeps happening, tell your administrator.',
    },
    other_lms_failed: {
      title: 'The course did not open',
      body: 'Go back to your other LMS and open the course again, in a new window. If it keeps happening, tell your administrator there.',
    },
    sign_in_unavailable: {
      title: 'The sign-in server is not answering',
      body: 'Wait a minute, then sign in again.',
    },
    sign_in_not_configured: {
      title: 'Sign-in is not set up yet',
      body: 'This server is missing a setting it needs for sign-in. Tell whoever runs it: the server log names the setting.',
    },
  },
  choose: {
    title: 'Choose your LMS',
    newLms: 'New LMS',
  },
  roles: {
    it_admin: 'Admin',
    admin: 'Admin',
    author: 'Creator',
    manager: 'Manager',
    auditor: 'Auditor',
    learner: 'Learner',
  },
};
