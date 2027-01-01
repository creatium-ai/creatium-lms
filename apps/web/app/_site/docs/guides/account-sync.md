# Account sync (SCIM)

Your directory adds, changes and turns off LMS accounts by itself. People still sign in the way they do now.

## Steps

1. In the LMS, open **Settings**, then **Sign-in**, and choose **Create token**. It is shown once, so put it straight into your directory.
2. In your directory, enter the LMS address and that token.

```text
https://lms.example.org/scim/v2
```

3. Start with one test person and one group.
4. Change their name, then turn the account off and on again. Check each change in the LMS.
5. Turn on the sync for everyone.

## Where to click

| Directory       | Where                                                                                        |
| --------------- | -------------------------------------------------------------------------------------------- |
| Microsoft Entra | A non-gallery enterprise application, then **Provisioning**                                  |
| Okta            | The **SCIM 2.0 Test App (Header Auth)** template. The header value is `Bearer` and the token |
| OneLogin        | A SCIM v2 Core provisioner                                                                   |

## What is synced

Names, work email, whether the account is on, and groups with their members. Groups inside groups are not supported.

Give a course to a group made by SCIM to reach people before they sign in. If SCIM adds people to a group made by hand, it controls only the members it added. Removing them through SCIM leaves any membership added by hand or through a [directory link](ldap.md#give-courses-to-a-directory-group).

## Change the token

Create a second token, switch the directory to it, then remove the first. Remove a leaked token at once.
