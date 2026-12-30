# Creatium

Creatium makes courses with AI. It is a paid service, and a company uses it with its own account. An
admin saves the account's API key in **Settings > AI > Creatium**. Authors then ask Claude or ChatGPT
for a course, and it arrives in the LMS as a draft.

## Set up the server

Creatium needs two settings that an [AI provider](ai-provider.md#set-up-the-server) can use too:
`CONNECTOR_SECRETS_KEY`, which encrypts the saved key, and `CONTEXT_INSTALL_MODE=connected`, which
lets the server call services outside it. `AI_ENABLED=true` is not enough: it lets the server call
only an AI provider.

`CREATIUM_API_URL` changes where Creatium is called. Leave it out unless Creatium gives you another
address. Only an https address at `creatium.com` is accepted: with any other, Creatium is off and
the log says so, and `/ready` shows `"creatium": false`. With Helm, it is `config.CREATIUM_API_URL`, and
the chart refuses any other address.

## Connect

1. In Creatium, make an API key. Your plan has to include API access.
2. In **Settings > AI > Creatium**, paste the key. **Check key** asks Creatium whether the key works.
   It costs nothing and saves nothing.
3. **Save**.

When the key was changed or removed after the page was opened, saving and removing do nothing. The page
then asks for a reload.

To limit what a leaked key could do, use a Creatium user made only for the LMS, leave out the
permission to delete, and give the key an end date.

## Make a course by chat

This also needs [assistants that may write](deploy.md#let-assistants-create-draft-courses), and
SCORM courses [turned on](deploy.md#scorm-and-cmi5-courses).

An author asks, for example, "Make a 10-slide course on ladder safety with Creatium". The assistant
lists your Creatium themes, agrees the details with the author, and sends the request. When Creatium
is done, the server fetches the course and adds it under **Courses** as an unpublished draft. The
chat can be closed meanwhile. A person checks the draft, and publishes and assigns it.

- **It spends Creatium tokens.** The assistant can ask what a course costs and how many tokens are
  left, and is told to say so before it asks for one. Pictures are charged on top. At most three courses are made at once for one organization. The
  same request sent twice is made once.
- **There is no budget here.** Anyone who manages courses can ask for one course after another, as
  long as assistants may create drafts. The Creatium account's own limits are what stops them.
- **What the author wrote goes to Creatium**: the title, topic, audience, objective and any source
  text. The LMS deletes its own copy once Creatium has the request, or the request fails.
- **The lesson also gets a link at Creatium that anyone who has it can open.** Creatium makes a SCORM
  package only of a published lesson. Do not put confidential material in one.
- **Learners play it from Creatium.** The package opens the lesson there, so their browser has to
  reach Creatium. The preview of a course plays it from there too, and Creatium may keep a record.
- **Change the key when no course is being made.** A course that is being made waits for a key of the
  same Creatium user. With another user's key it cannot be fetched, but its lesson stays in Creatium.
- **Spoken practice works.** The browser asks the learner before it lets a lesson use the microphone.
  Only lessons fetched from Creatium may ask: a package that somebody uploads never can.
- **Asking for the same again** while a course is being made does not make, or charge for, a second
  one. A new description is taken over, unless somebody has already worked on the draft.
- Creatium has 11 hours to finish. If a course fails, the author can ask the assistant why. A lesson
  that Creatium did finish stays in your Creatium account.

### Start from a course you have

An author can also ask for a changed version, for example "Make our ladder course again, but for
scaffolding". Creatium copies its lesson, changes the copy, and makes new narration and a new video.
The result is a new draft, and the first course stays as it is.

- **Only courses that Creatium made here** can be used. Uploaded packages and videos cannot.
- It starts from the lesson at Creatium. What somebody changed in the LMS, such as the title, is not
  in it.

## How the key is kept

- It is encrypted with AES-256-GCM before it reaches the database. What opens it is the server's
  install key, which is not in the database or its backups.
- The encrypted text is tied to the organization. Copied to another one, it does not open.
- It is never shown again, only its last four characters. It is not in logs or the audit log, which
  record only that it was saved or removed, by whom and when.
- It is sent only to Creatium, over https, and a redirect is refused.
- Only an admin (`platform.manage`) can save, check or remove it.

Whoever controls the running server can still read it, because the server has to open the key to use
it. Removing the key here does not delete it at Creatium, so delete it there too.

To change the install key, follow [these steps](ai-provider.md#change-the-install-key). The Creatium
key is encrypted again at the same time, and the log says `creatium keys sealed again`.
