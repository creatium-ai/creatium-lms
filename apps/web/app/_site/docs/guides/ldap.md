# LDAP and Active Directory

People sign in with their directory password. The LMS only reads the directory and never changes it.

## Before you start

- Access to [Keycloak's console](own-server.md#open-the-keycloak-console)
- An LDAPS address your sign-in service can reach, usually on port 636
- A service account that may read people and groups
- Mail settings and **Verify email** turned on in Keycloak's `lms` realm. People are matched by a verified email
- People added to the LMS first, by hand or with [account sync](account-sync.md)

## Steps

1. In a private terminal on a trusted machine, set these values. Do not save the passwords in a file.

| Setting                                | What it is                                    |
| -------------------------------------- | --------------------------------------------- |
| `KEYCLOAK_URL`                         | The https address of your sign-in service     |
| `KEYCLOAK_ADMIN_TOKEN`                 | A short-lived admin token for the `lms` realm |
| `LDAP_CONNECTION_URL`                  | Such as `ldaps://dc.example.org:636`          |
| `LDAP_BIND_DN`, `LDAP_BIND_CREDENTIAL` | The service account and its password          |
| `LDAP_USERS_DN`, `LDAP_GROUPS_DN`      | Where people and groups are kept              |
| `LDAP_VENDOR`                          | `ad` for Active Directory, or `openldap`      |

2. Run the installer from the repo folder. It needs Node 26.

```bash
node scripts/apply-ldap.mjs
unset KEYCLOAK_ADMIN_TOKEN LDAP_BIND_CREDENTIAL
```

3. Compare the counts it prints with your directory.
4. Open the LMS and sign in as one person from the directory.

## Give courses to a directory group

1. Check that Keycloak sends the full group paths in the access token. See the mapper in `docs/group-role-mappings.md`.
2. In **People → Groups**, open a group made by hand or make one. Everyone in this LMS group gets the courses.
3. Choose **Link directory group**. Enter the exact path, such as `/Support`, and choose **Save link**. Each directory group can link to one LMS group in your company.
4. Choose **Give a course**. Have a member sign in and check for **From the directory** beside their name.

People join or leave when they use the LMS with an updated group list. A parent group does not include its subgroups. The LMS keeps the last list if Keycloak sends none. An empty list means the person has left all linked groups.

People added by hand or through [account sync](account-sync.md) stay. So do courses given by hand and progress on courses they lose. For people who have yet to sign in, send group members through account sync or add them by hand.

If the directory group is renamed or removed, choose **Edit directory link**. Save the new path or choose **Unlink**. Both remove memberships from the old link right away. Renaming the LMS group keeps the link.

## After that

- Keycloak checks for changed accounts each hour and all accounts daily. This does not update LMS groups on its own.
- Someone disabled in Active Directory can no longer sign in.
- Passwords are changed in the directory, not in the LMS.

If your directory uses its own certificate authority, see `docs/sign-in-ldap.md`.
