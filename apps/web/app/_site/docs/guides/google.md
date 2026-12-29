# Continue with Google

Adds one button to the sign-in, sign-up and invite pages. It is off until you set it up, which takes about 10 minutes.

## Before you start

- [Email](email.md) works
- [Sign-in accounts from invites](people.md) are on
- People can sign in with an emailed code

## Steps

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients), create an OAuth client of type **Web application**.
2. Under **Authorized redirect URIs**, add the address people open, followed by `/auth/google/callback`:

```text
https://learn.example.org/auth/google/callback
```

3. Copy the client ID and the client secret into `.env`:

```bash
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET='your-client-secret'
```

4. [Restart the LMS](settings.md#after-a-change). The button shows within two minutes.

## Good to know

- Nobody gets into a company they were not invited to
- Gmail and Google Workspace work at once. Other addresses get an emailed code
- Two-step sign-in still applies
- A company with its [own sign-in](sign-in.md) does not show the button

## The button does not show

Look in the API's log for `Google sign-in is off`. It names what is missing. The button also stays hidden when Google is already set up in Keycloak.
