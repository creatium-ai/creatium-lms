# Creatium

Creatium makes courses with AI. It is a paid service, and a company uses it with its own account. An
admin saves the account's API key in **Settings > AI > Creatium**. Nothing in the LMS makes courses
with it yet: this page is the base for that.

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
