# Learner themes

A theme is a whole look for the learner app, not only its colors. It brings its own components, so
themes can place the same things in different ways. Everything lives in
`apps/web/app/(learner)`.

| Part                    | What it does                                                         |
| ----------------------- | -------------------------------------------------------------------- |
| `layout.tsx`            | Draws the theme's frame once, around every page.                     |
| `page.tsx`              | Loads the data and hands it to the theme. Knows nothing about looks. |
| `_guard/`               | Checks who is asking. Every page goes through `learnerPage`.         |
| `_course/`, `_player/`  | The course player: video, links, packages and progress. Shared.      |
| `_home/`                | What Home holds: the person, the coach and the skills.               |
| `_learning/`            | What the other screens hold: skills, courses, scores and connectors. |
| `_themes/types.ts`      | What every theme must provide: the frame and each screen.            |
| `_themes/navigation.ts` | The menu items. A theme can show fewer.                              |
| `_themes/_shared/`      | Parts that are the same in every theme. Each colors them itself.     |
| `_themes/atlas/`        | "Atlas", the default: Paper with a board of all courses as its home. |
| `_themes/paper/`        | "Paper": ink on warm paper, a course and its modules.                |
| `_themes/studio/`       | "Room": dark glass over a picture of a room, the coach beside it.    |

## Add a theme

1. Add its id to `LEARNER_THEMES` in `packages/contracts/src/brand.ts`, and to `LEARNER_THEME_IDS` in
   `packages/db/src/schema/organisations.ts`. The database needs no migration.
2. Make a folder next to `paper` with your own version of everything in `types.ts`, and list it in
   `_themes/index.ts`. Leave one out and the type check fails. A part of `_shared` gets the theme's own
   styles with `withLook`: see `paper/look.ts` and `paper/parts.ts`.
3. Take the picture of its home for the choice on **Admin > Brand** (see below), and list it in
   `apps/web/app/admin/(shell)/brand/_screen/previews.ts`.
4. Put its pictures in its own folder and import them, so browsers can keep them. Give the one behind
   the pages as `picture`: it loads first. Use only pictures the project may publish.
5. Run `pnpm --filter @open-lms/web test`. The theme tests run on every theme in the list.

The frame gets no person while nobody is signed in. It then draws no menu and no account.

The course player is shared, so a theme does not draw it. It gives the player a `Panel` to sit in,
and colors it by laying its own tokens over Maker's: see `maker-colors.tsx` in
each theme.

A course made of modules opens on the theme's `Course` screen: its modules, its items and how far the
person is. Each item opens on a page of its own, `/courses/<course>/items/<item>`, with the shared
player, Previous and Next, and the list of the course. A course of one item, and every course that
was never divided, opens straight in the player and has no list.

A frame with something fixed at the bottom, such as the tab bar on a phone, sets the css variable
`--covered-bottom` to its height, so a video or a package fits above it.

It has to work without a coach and without skills, and on a phone, a phone on its side, a tablet and
a desktop.

While a page loads, its `loading.tsx` shows the theme's `Loading` with the shape of that page. Build
each shape from the page's own classes and parts, so nothing moves once the page is there, and put
nothing in it that takes the focus. `LOADING_SCREENS` in `types.ts` lists the shapes; pages with the
same layout share one.

## Take the sample pictures

**Admin > Brand** shows a small picture of each theme's home, with a sample learner's courses. When
a home or its colors change, take all pictures again and look at them before you commit them:

```bash
pnpm --filter @open-lms/e2e take:look-previews
```

It builds the web app, opens each home with the mock API at 1440 by 900 pixels, and writes to
`apps/web/app/admin/(shell)/brand/_screen/previews/`: `<id>.webp`, 960 by 600 pixels, and
`<id>.json`, which says where the photos, the large card, the accent and the dark glass are. There
the page draws a company's own colors (`preview-colors.ts`). `look-pictures.spec.ts` compares each
picture with the home learners get, and is red when one is out of date.

## Use a theme

An admin picks one theme on **Admin > Brand**, and every learner of the organisation sees that one.
Learners have no choice of their own. The API gives the choice with the rest of the brand, so a page
and its loading screen are drawn in the right theme from the start.

Until an admin has picked one, the install decides: set `LEARNER_THEME` to `atlas`, `paper` or `studio`. Empty,
or an unknown id, is `atlas`. A saved theme that no longer exists counts as none picked, so
the install decides again. When the brand cannot be read, a learner keeps the theme they last saw.

## Adjust the learner pages

Under **Admin > Brand > Learner pages** an admin can adjust every theme a little. Each choice shows in
the sample beside it at once, and saves itself:

- **Behind the pages**: the picture, or only the color of the theme.
- **Text in lessons**: standard or large, for written lessons.
- **Line spacing in lessons**: standard or roomy, for written lessons.

Until something is chosen, nothing changes. `LearnerLayoutScope` puts the choices around the frame: a new
theme draws its plain background for `[data-ground='plain']`, and uses `--lesson-scale`, `--lesson-room` and
`--lesson-gap` where it sets the size or the spacing of written lessons itself.

## Name the install

Without any setting, learners see the name an admin gave the company, during setup or later in Settings,
beside the menu, in the footer and in the browser tab. Until there is one they see "Your LMS".

On a site for many companies (`COMPANY_ADDRESSES=true`) each company's learners see their own company:
its logo, or else its name. The settings below are then for the site, on pages where nobody has signed in.

Set `LMS_NAME` to show another name than the company's in those places. Emails with a code and the
[AI connector](architecture/mcp-server.md) use it with "LMS" at the end: `Acme` becomes "Acme LMS", and
"Acme LMS" stays as it is. A connector that was added before the name changed can keep its old name until it is added again.

Our Keycloak image also needs `LMS_NAME`. At each start it makes that the **Display name** of the `lms` realm,
which its emails use. Empty keeps the name the realm has. The **HTML Display name** is never changed.
Compose and the one-container image pass the name on. On Render, Railway and CapRover, set it on `web`,
`api` and `auth` and redeploy them. With Helm, give your
[own Keycloak](../deploy/helm/README.md#4-set-up-keycloak) the same name as `learner.name`.

Set `LMS_LOGO` to show a logo beside the menu in place of the name. Give the https address of a
picture that reads well on dark glass for the Room theme, or on light paper for Paper and Atlas, or a path on this
site, such as `/logo.png`. The name is still read out by screen readers. Any other address, such as
`http://` or `//example.com/logo.png`, is ignored and the name is shown.

Set `LMS_ICON` to an https address or a path on the LMS such as `/icon.png` for the browser tab.
Give Keycloak the same setting. Compose and the one-container install do this for you.
On the front page, `LMS_FRONT_PAGE_MARK` takes priority. A company can publish a **Tab icon** under
**Brand → Logo**. Otherwise the tab uses its logo, then the installation icon. On Keycloak pages
only a roughly square logo can stand in for the icon.

Set `LMS_LOGO_ON_LIGHT` to the same logo in dark colors. It shows on the admin's sign-in, sign-up and
setup pages, which are light. Without it those pages write the name out.

Keycloak draws the password page itself, and the pages for a one-time code or a new password. They
have the same photo and heading as the admin's sign-in. To show the logo there too, open the `lms` realm's settings
in its admin console and set **HTML Display name** to `<img src="https://…" alt="Your name">`.

Set `LMS_SIGN_IN_TITLE` for your own heading on the sign-in page, and `LMS_SIGN_IN_TEXT` for the line
under it. Admins and learners see the same words then. They are plain text: tags show as they are
written. With one of them empty, that one keeps the usual words.

Give Keycloak the same two settings, for the pages it draws. Docker Compose does. On any other
install set them on the Keycloak service that runs our image, and restart it: the words are applied
at every start. To go back, set them to empty and restart, don't only remove them. A heading that
an administrator wrote in Keycloak, under **Realm settings > Localization**, is left alone.

The home always shows a coach. Set `LMS_COACH_URL` to connect it: "Talk to your coach" then opens that
https address beside the page, and every other page has "Ask your coach". Without an https address the
home says that the coach is not connected yet, and the other pages leave it out. The Room theme leaves it
out of the home too, so the courses get the whole page. Atlas has "Ask your coach" in the bar on every page. `LMS_COACH_NAME` is
its name and `LMS_COACH_IMAGE` the https address of its picture; without a picture the first letter of
the name shows. The coach is the same for everyone.

An admin of an organisation can set its own coach on **Admin > Settings > AI > AI coach**: on or off, name,
link and picture. What they leave empty comes from the settings above. The coach is
hidden when **Show the coach to learners** is off, and while the API can't say whether it is on. The link
must start with `https://` and can't be a page of this LMS.
Every change is in the audit log, by the name of the field and not its value.

Docker Compose passes these and `LEARNER_THEME` from `.env`. The Helm chart takes them as
`learner.name`, `learner.logo`, `learner.icon`, `learner.logoOnLight`, `learner.frontPage.enabled`, `.mark`, `.link` and `.hostedPrice`, `learner.signInTitle`, `learner.signInText`, `learner.coach.url`, `.name` and `.image`, and `learner.theme`.

## Show a front page

Set `LMS_FRONT_PAGE=true` on the web app to show visitors a page about the LMS at its bare address, `/`.
It is off by default, and `/` then leads to sign-in. With it on:

- Someone who is signed in still goes straight to their LMS from `/`. Everyone can sign in at `/sign-in`,
  and each company keeps [its own address](deploy.md#company-addresses).
- The main button is **Sign up** while [companies can sign themselves up](deploy.md#let-a-company-sign-itself-up).
  Otherwise it is **Log in**.
- The page shows `LMS_NAME`, `LMS_LOGO_ON_LIGHT` at the top and `LMS_LOGO` at the bottom, each with
  "LMS" beside it. Without a logo it shows a book and the name.
- `LMS_FRONT_PAGE_MARK` is a small square logo for the browser tab and the round picture: an https
  address, or a path on this site. `LMS_FRONT_PAGE_LINK` is the https address of your own website, for the footer.
- `LMS_HOSTED_PRICE` is what you charge to run the LMS for a company, as in `$3 per learner per year`.
  The page says it only while companies can sign themselves up. It takes no payment. Empty says no price.
  A line under it can follow a `|`, as in `$3 per learner per year|Free while we launch`.
  In a `.env` file, put the whole value in single quotes, or Compose reads `$3` as a variable.
- Its docs are at `/docs`. `/llms.txt`, `/llms-full.txt` and `/install-prompt.txt` hold them as text for AI assistants.
- Search engines may list the front page and the docs, and nothing else: every other page answers with
  `X-Robots-Tag: noindex`. `/robots.txt` and `/sitemap.xml` use the address in `LMS_WEB_URL`. To keep a
  test server out of search engines, add `X-Robots-Tag: noindex` to every answer in the proxy.

The page is about this open-source project. To change its words, edit
[`landing.html`](../apps/web/app/_site/landing.html) and build your own image. The guides are in
[`_site/docs/guides`](../apps/web/app/_site/docs/guides), in the order of [`menu.ts`](../apps/web/app/_site/docs/menu.ts).

## Change the brand

An admin changes how the company looks on **Admin > Brand**. Colors and the theme save themselves, with
**Undo** beside them. The logo and pictures wait for **Publish**. The first time, the setup steps ask for the logo and the color too. People
see it from the next page they open. Every change is in the audit log.

| Choice        | In the admin                        | On the learner screens              |
| ------------- | ----------------------------------- | ----------------------------------- |
| Learner theme | Not shown                           | All of them                         |
| Color         | The menu, headings and buttons      | Paper, Atlas: buttons. Room: glass  |
| Logo          | In the menu, if about square        | In the menu, in place of `LMS_LOGO` |
| Tab icon      | In the tab, and for a wide logo     | In the browser tab                  |
| Learner home  | Not shown                           | The picture behind every screen     |
| Admin home    | Behind the greeting on Home         | Not shown                           |
| Sign-in page  | On sign-in at the company’s address | On sign-in at the company’s address |

A color that is too pale for its place is darkened there, so any two colors make pages that read well.
In the Room theme the learner screens stay dark glass, because they are drawn for it.

The **Tab icon** row follows the logo until you choose an icon. The browser fits it inside a
transparent square up to 256 pixels across. **Get my brand** can suggest a website icon if it is
square and at least 32 pixels across. **Undo** at the top discards drafts and **Reset** restores the fallback
when you publish.

A logo or picture can be an SVG, PNG, JPG or WebP. The browser makes it smaller before it is sent,
which also drops what a photo carries unseen, such as where it was taken. An SVG is drawn in the
browser and only the drawing is sent, so no script in it is ever kept. Each picture is kept in the
database, at most 600 KB, so it is part of the backup. Signed-in people of that organisation can load
it. The logo, tab icon and sign-in picture can also be loaded without signing in, at the company's own
address, because its sign-in page shows them. Each theme lays a veil of its own over the background,
because it may be any color, even white.

The sign-in page of the install itself keeps the standard look: nobody is signed in yet, so the
company is not known. The page at a company's own address wears its logo, color and picture.
An admin who may change the brand can also change the picture on admin Home right there.

A theme gives the address of its own picture as `picture`, and draws the organisation's when its frame
gets a `background`. The colors come as `look`, and a theme turns them into its own CSS variables: Paper
with `learnerStyle`, Room with `studio/room-style.ts`. Atlas uses the frame and the other screens of Paper.
It sets `showsTotals`, so its home also gets the numbers of all their courses.

## Add a screen

Add the screen to `LearnerTheme` in `types.ts`. The type check then names every theme that still
needs it. Export the page with `learnerPage`, or the guard's test fails. Put a `loading.tsx` right beside the
page: `export default loadingOf('<shape>')`. A page with other pages under it goes in a folder of its
own, such as `courses/(list)`, or its shape would also show for those.

## See it with sample data

The person, Home's skills, their courses, the course player, Analytics, Upskill and Settings are real.
Home shows the level of each skill in the person's profile, and a dot when their job role sets a
target. While there are no skills, it shows the person's courses as cards in their place: started
ones first, finished ones last, from the first page that has a course to show. Its coach comes from
the settings above. As many cards show as fit the window, and arrows turn to the rest: see
`studio/card-grid.ts`.

Analytics adds up what the API recorded for the person's courses, and shows the level and target of
each skill. Upskill opens one of those skills, or what one course holds. Practice scores and what
helps with a skill are not connected yet. Those places say so, or stay off Home.

Time spent is what videos and packages report. A link records none, so a person with links only sees
a dash.

In development, set `LMS_SAMPLE_LEARNER=true` to see an invented learner on every screen, with no API
running. Production ignores it. The browser tests never turn it on, so the sample screens are only
covered by the unit tests.

To connect more real data, change `_home/load.ts` and `_learning/load.ts`: turn what the API answers
into the shapes in the two `model.ts` files. The API has no pictures or due dates for a course yet, no
scores, and no link from a skill to a course.
