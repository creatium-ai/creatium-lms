# Roles from sign-in groups

Give everyone in a group the same LMS role. When someone joins the group, they get the role the next time they sign in.

To give courses instead, [link the directory group](ldap.md#give-courses-to-a-directory-group) under **People → Groups**. No role is needed for learners.

## Steps

1. Open **Admin**, then **Settings** and **Sign-in**.
2. Under **Roles from groups**, choose **Add a mapping**.
3. Enter the group exactly as your sign-in provider writes it, capital letters included.

| Where the group comes from | What to enter           |
| -------------------------- | ----------------------- |
| Keycloak or LDAP           | `/Training/Editors`     |
| SAML                       | `saml:work-sso:Editors` |

4. Choose the role and save.

## Good to know

- People need an LMS account first. A mapping gives a role, not an account.
- Anyone who can add people to the group can give its role. Keep the list of who may do that short.
- If you [require two-step sign-in](two-step.md#require-it-of-every-admin), Admin and Auditor also need it set up in Keycloak.
- In Claude and ChatGPT, a role from a group counts for 24 hours after the person last signed in and opened the LMS in a browser. After that they do so once more.
- Removing a mapping takes the role away at once. People who also have it another way keep it.
- An existing Keycloak needs a **Group Membership** mapper. The settings are in `docs/group-role-mappings.md`.
