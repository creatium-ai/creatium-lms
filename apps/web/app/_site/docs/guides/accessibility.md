# Accessibility

Everyone should be able to learn here, also with a keyboard, a screen reader or large text. This page says what we check, what works and what doesn't yet.

## Our aim

We build for the Web Content Accessibility Guidelines (WCAG) 2.2, level AA. We do not claim that every page meets all of it. Nobody outside the project has audited the LMS yet, and software can find only part of the problems.

Last updated January 1, 2027.

## What we check

These checks run in a real browser before a change is added to the LMS. They stop the change when they find a problem.

| What                  | How                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Common problems       | axe checks the WCAG A and AA rules it knows on learner, admin, sign-in and docs pages, at desktop and phone size |
| The main work by keys | Starting to sign in, enrolling, opening a lesson and saving a report, without a mouse                            |
| Names and messages    | The same steps find each control by the name and role that a screen reader gets                                  |
| Small screens         | Many pages down to 320 pixels wide, with no scrolling sideways                                                   |

## What works

- **Keyboard.** The first link on a learner or admin page skips to its content. On a new learner page, the focus starts at the content.
- **Order without dragging.** Modules and lessons can be moved from a menu too.
- **Color.** Words in your company's colors are made darker or lighter until they can be read on their background.
- **Video.** A video you upload can have captions in up to 10 languages, and a transcript beside it.
- **Writing.** **Check accessibility** in the lesson editor finds pictures without a description, skipped headings and tables without headers.
- **Movement.** Most movement stops when a device asks for less of it.
- **Certificates.** The PDF has tags for screen readers.

## What doesn't work yet

- **Screen readers.** We have not yet gone through the main work with NVDA, JAWS, VoiceOver or TalkBack. The checks above only read the names and roles.
- **Captions are not made for you.** A video without a captions file has none. A linked video has what its own site offers.
- **Packages and tools from others.** SCORM and cmi5 packages, web pages, coaches and outside tools bring their own screens. Ask whoever made them.
- **Uploaded PDFs.** The LMS does not check or repair them.
- **Language.** The screens are in English, and a lesson in another language is not marked as one. A screen reader may say it wrong.

## Make your courses easier to use

1. Describe each picture, or mark it as decoration.
2. Choose **Check accessibility** before you publish a lesson.
3. Add captions to each video you upload.
4. Try the course once with only the keyboard: **Tab**, **Enter**, **Space** and the arrow keys.

## Tell us about a problem

Learners can ask their admin first. Anyone can [tell us](https://github.com/creatium-ai/creatium-lms/issues/new/choose). Say which page it is, what you wanted to do, and which browser and screen reader you use. Leave out names and other personal details, because everyone can read it.
