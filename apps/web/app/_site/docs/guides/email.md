# Invites by email

Send invites through your own mail server. Until you set this up, the admin gets a link to copy for each invite.

## Steps

1. Add your mail settings. On your own server they go in `.env`.

```dotenv
SMTP_HOST=smtp.example.org
SMTP_PORT=587
SMTP_USER=lms-mailer
SMTP_PASSWORD='your-mail-password'
MAIL_FROM="Example School <no-reply@example.org>"
LMS_WEB_URL=https://learn.example.org
```

2. Let only the account that runs the LMS read that file.

```bash
chmod 600 .env
```

3. Start the LMS again, so it reads the new settings.

```bash
docker compose -f deploy/compose/docker-compose.yml --env-file .env up -d --wait
```

4. Invite an address of your own that is not in the LMS yet. The link in the email works for 7 days.

## If an email does not arrive

The invite is still made, and the admin can copy its link. The API log has a line `invite mail failed` with a reason.

| Reason starts with             | What to check                                    |
| ------------------------------ | ------------------------------------------------ |
| `EDNS`, `ESOCKET`, `ETIMEDOUT` | The host, the port, and the network between them |
| `ETLS`                         | The mail server's certificate                    |
| `EAUTH`                        | The user name and password                       |
| `EENVELOPE`                    | The sender address in `MAIL_FROM`                |
