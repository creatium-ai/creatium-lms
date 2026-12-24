# Install Open LMS

## Choose a project

Pick the Google Cloud project the LMS goes in, or make a new one. Google asks for a payment card
if you have never used it.

No project in the list? The picture at the top right shows which Google account you are using. Open
this page again with the account that has the project.

<walkthrough-project-setup billing="true"></walkthrough-project-setup>

Then click **Next**.

## Install

Click the **Copy to Cloud Shell** icon next to this line, then press **Enter** in the black window.
If Google asks whether Cloud Shell may act for you, click **Authorize**.

```bash
GOOGLE_CLOUD_PROJECT=<walkthrough-project-id/> bash deploy/google-cloud/install.sh
```

It asks where your learners are and starts after you press **Enter**. Google charges about 30 US
dollars a month for the server until you delete it.

## Create your account

After 5 to 10 minutes a link appears in the black window. Open it, type your name, email and a
password, and your LMS is ready.

If you closed the window, run the same line again. It shows the link again.

**A backup is made every day by itself** and kept for 14 days. To go back to one, run this and pick a
day:

```bash
GOOGLE_CLOUD_PROJECT=<walkthrough-project-id/> bash deploy/google-cloud/install.sh --restore
```

**To delete the LMS** and stop paying, run this. It deletes every course and person in it, and all
the backups:

```bash
GOOGLE_CLOUD_PROJECT=<walkthrough-project-id/> bash deploy/google-cloud/install.sh --remove
```
