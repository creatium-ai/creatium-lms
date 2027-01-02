# AI provider

AI features use the organization's own account at a provider. An admin picks the provider and
saves its key in **Settings > AI > AI provider**. An OpenAI key also makes [course pictures](#course-pictures).
On a connected server, authors can use the selected provider to draft a written lesson, and, when
an admin allows it, learners can ask it to explain one.

| Provider     | Where requests go                                                      |
| ------------ | ---------------------------------------------------------------------- |
| OpenAI       | `api.openai.com`                                                       |
| Anthropic    | `api.anthropic.com`                                                    |
| Google       | `generativelanguage.googleapis.com`                                    |
| Azure OpenAI | Your resource: `*.openai.azure.com` or `*.cognitiveservices.azure.com` |

## Set up the server

**On [Google Cloud](deploy.md#google-cloud)** the install button has done all of this. Go to
[Add a provider](#add-a-provider).

**On Render, Railway, CapRover, Coolify and Dokploy** a new install has its install key already. Start
at step 3 and set it on `api`. On Coolify and Dokploy, set it in the project's environment variables.

1. Make the install key: `openssl rand -base64 32`.
2. Set `CONNECTOR_SECRETS_KEY` to that value, or `CONNECTOR_SECRETS_KEY_FILE` to a file that holds
   it. It encrypts every AI provider key in the database, and every [connector](connectors.md) key.
   If connectors are on, it is set already. With Helm, put it in the API Secret. With Compose, a
   file also has to be mounted into the `api` container.
3. Let the server call a provider, in one of two ways. With neither, no AI provider is called.

   - `AI_ENABLED=true` lets it be called, and nothing about a learner leaves the server. The key can
     be saved and checked, and makes course pictures. A feature that writes text stays off.
   - `CONTEXT_INSTALL_MODE=connected` allows every AI feature.

   The second one also lets [learner context](architecture/context-packet.md) go to coaches, for the
   fields allowed on each coach, and names or emails to an [LTI tool](architecture/lti.md) whose
   admin allowed them.

4. Restart the API. `/ready` shows `aiProvider: false` when the install key cannot be used, and the
   log names the setting to fix.

With Compose, "restart" on this page means [these lines](upgrade.md#restart-with-new-settings). A plain
`docker compose restart` keeps the old settings.

Keep a copy of the install key apart from the database backup. Without it nobody can open the saved
keys, and each one has to be entered again. It is not the LTI key: see
[both keys](deploy.md#encryption-keys).

`AI_BASE_URL` does nothing today and is not needed here.

## Add a provider

1. Make an API key in your account at the provider.
2. In **Settings > AI > AI provider**, pick the provider, paste the key and choose the model. For Azure,
   give the endpoint of the resource, and the name of your deployment as the model.
3. **Check key** sends one short request, which the provider may bill, and saves nothing.
4. **Save**. A new key is checked first, and is not saved when the provider refuses it. The first provider saved is put in use. For another one, press **Use this provider**.

The suggested Anthropic model needs 30-day data retention at Anthropic. An account with zero data
retention can enter `claude-opus-5-5` instead.

Only an admin (`platform.manage`) sees this section. A saved key is never shown again, only its
last four characters. Saving, choosing and removing are in the audit log, without the key.
Removing a key does not delete it at the provider, so delete it there too. When the provider in use
is removed, no other one takes its place until someone chooses it.

When the key was changed or removed after the page was opened, saving, checking and removing do nothing.
The page then says so and shows what is saved now. A typed key is not sent to a provider in that case.

## Written lessons

On an empty page, choose **Draft with AI**, enter a topic and select **Generate draft**.
The provider receives the topic and writing instructions. It may charge the company's account.
Review the text, then choose **Discard** to try again or **Insert draft** to edit and save it
like any other text. The title and existing page content stay private.

### Explain a lesson to a learner

A learner can choose **Explain this lesson** above a written lesson, and gets its main points in a few
short paragraphs. The provider receives the words of the lesson, what its pictures are said to show, and
writing instructions. It gets no addresses of links or videos, no pictures, and nothing about the learner.
It may charge the company's account. The LMS does not save the explanation. It stays while the learner has
the site open, so opening the lesson again asks nothing. After that it is written again.

This is off until an admin turns it on in **Settings > AI > AI provider**. Turning it on or off is in the
audit log. It also needs a provider in use and a server that allows AI features that write text
(`CONTEXT_INSTALL_MODE=connected`). The button is missing for a lesson of a line or two and for one too long to send
whole. Only somebody who can open the lesson can ask, up to 10 times in 10 minutes. All learners of a
company together can ask 300 times an hour.

## Course pictures

With an OpenAI key saved, the LMS can make the picture of a course: a calm photo about its subject, in a
bright white room, with one item in the company's main color. OpenAI bills the company's own account.
The key is used for this also when another provider is in use for text.

- **For one course.** An author presses **Make a picture** where the course's picture is changed.
- **For new courses.** An admin turns on **Make a picture for new courses**. It is off at first. A new course
  nobody chose a picture for gets one a minute or so later. If that fails, it keeps its default photo.

A picture that somebody chooses or uploads meanwhile is never replaced. Each order is in the audit log.

| Setting on the API        | What it is                                                                               | Default                  |
| ------------------------- | ---------------------------------------------------------------------------------------- | ------------------------ |
| `COURSE_PICTURE_MODEL`    | The [OpenAI image model](https://developers.openai.com/api/docs/guides/image-generation) | `gpt-image-2.6-sunburst` |
| `COURSE_PICTURE_QUALITY`  | `low`, `medium` or `high`                                                                | `medium`                 |
| `COURSE_PICTURES_PER_DAY` | The most one company makes in 24 hours, with those that failed. `0` makes none           | `50`                     |

The price depends on input and output tokens. For example, at $30 per million image output tokens,
1,132 output tokens would cost about 3.4 US cents, plus the prompt. This example is not a fixed
price per picture. See [OpenAI's prices](https://developers.openai.com/api/docs/pricing).
For each order the LMS sends one request and never repeats it by itself.

A picture is made in the API's own process after its answer. On a host that stops the processor between requests,
such as Cloud Run with its standard setting, it can stand still until the next request comes. It is given up
after three and a half minutes, and an author can ask again.

An Azure OpenAI key makes no pictures: there the picture model has a deployment of its own, which the page does
not ask for.

## What leaves the network

- The key, the model name and the text an AI feature sends go to the provider in use, over HTTPS.
  Nothing goes to the LMS project.
- **Check key** sends only a fixed sentence, with no data of the organization.
- A course picture sends the start of the course's name, description and learning objectives, and the company's
  main color. Nothing about a learner.
- OpenAI, Azure OpenAI and Google are asked not to store the request (`store: false`). Each
  provider's own terms still decide what it keeps, for example to look for abuse.

## Networks with a proxy

If the API reaches the internet only through a proxy, **Check key** says that the provider did not
answer until the API is told to use the proxy. Set these on the API and restart it:

- `NODE_USE_ENV_PROXY=1`. Without it, `HTTPS_PROXY` is ignored.
- `HTTPS_PROXY`: the address of the proxy.
- `NO_PROXY`: the hosts inside your network that the API calls, such as Keycloak and the file store.

Compose does not pass these on. Add them to `api` in a Compose file of your own.

## Change the install key

1. Set `CONNECTOR_SECRETS_PREVIOUS_KEY` to the old key and `CONNECTOR_SECRETS_KEY` to a new one, and
   restart every API server. AI keys are encrypted with the new key as the API starts.
2. With more than one API server, wait until all of them are new, then restart them once more with
   both keys still set. This also covers a key that was saved through an old server meanwhile. Until
   then an old server may say that a key can no longer be read. Do not replace it: that passes.
3. Look in the log for `ai provider keys sealed again` and, with a [Creatium key](creatium.md) or a
   [meeting server](online-meetings.md) saved, `creatium keys sealed again` and
   `meeting server secrets sealed again`. `lost` must be `0` in each. A start that finds nothing to do for one
   of them writes no line for it.
4. With connectors on, wait until [each of them](connectors.md#change-the-encryption-key) has the
   new key too.
5. Remove `CONNECTOR_SECRETS_PREVIOUS_KEY` and restart.

Keep the old key for as long as you keep a database backup made with it. After restoring such a
backup, set the old key as `CONNECTOR_SECRETS_PREVIOUS_KEY` again and start from step 1.

A key the server can no longer open is marked in Settings. Replace it there.
