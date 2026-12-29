# AWS

One page of settings installs the LMS on one server in your own AWS account, with HTTPS. Best for a trial.

## Before you start

- An AWS account where you can create the stack and open a private Session Manager terminal on the server
- Know which plan you have at AWS, the free plan or the paid plan. In most new accounts, click the name at the top right: on the free plan it shows **Free plan status**
- Money or credit for the server, until you delete it

| At AWS you have | Server           | A month in US East  | A month in Mumbai   |
| --------------- | ---------------- | ------------------- | ------------------- |
| **Free plan**   | `c7i-flex.large` | About 70 US dollars | About 70 US dollars |
| **Paid plan**   | `t3.medium`      | About 38 US dollars | About 41 US dollars |

These are the prices of 24 December 2026, before tax, with the disks and the address. The daily copies cost 5 cents a month for each GB they take. A `t3.medium` that is busy for hours on end costs a little more. Other regions have other prices.

**The free plan of AWS ends** when its credit is used up, and after six months at the latest. The 100 US dollars you get at the start last about six weeks for this server. Then the LMS stops unless you upgrade to the paid plan, so do that before:

- **Most new accounts:** open [AWS Settings](https://settings.aws.com), then **Billing** and **Upgrade**
- **If your account is not there:** use the [upgrade page](https://console.aws.amazon.com/billing/home?#/freetier/upgrade) of the AWS console

On the paid plan, AWS Settings also lets you set a **spend limit**. When it is reached, AWS stops the server, and the LMS with it, until you raise the limit. After 90 days without that, AWS deletes the data.

## Install

1. Sign in to AWS and open the [filled-in page](https://console.aws.amazon.com/cloudformation/home#/stacks/create/review?templateURL=https://TEMPLATE-BUCKET.s3.us-east-1.amazonaws.com/open-lms.yaml&stackName=open-lms).
2. If you see a region at the top right, choose one close to your learners. The LMS goes there and cannot move later. If the page is empty after that, open the link again. If you see none, your account has one fixed region and there is nothing to choose. [AWS Settings](https://settings.aws.com) shows it under **Additional info** of your project. A few regions, such as Osaka, Melbourne and Calgary, do not have the server for the free plan and do not work.
3. Choose **Free plan** or **Paid plan**, as in your AWS account. For a new LMS, set **Open a terminal on the server from AWS** to **Yes** so you can read the setup code. Leave the rest as it is.
4. Check the box about IAM resources at the bottom. One role makes the daily copies. The other lets the server connect to Session Manager.
5. Press **Create stack**, and wait about 10 minutes until the stack says `CREATE_COMPLETE`.

## Create your admin account

1. In CloudFormation, open the **Outputs** tab and copy `SetupLink`, including the final `#setup=`. It needs a private code before you open it.
2. In EC2, select the server named after your stack. Choose **Connect**, **Session Manager**, then **Connect**. In a private session without session logging, run `sudo cat /srv/open-lms/setup-code`. Copy just the 32 letters and digits and end the session.
3. Paste the address into your browser and add the code immediately after the equals sign. Open the complete link and enter your name, email address and a password. The [setup wizard](after-install.md#finish-the-setup) opens.
4. In CloudFormation, [update the stack](#change-the-server) and set **Open a terminal on the server from AWS** back to **No**.

Keep the complete link private. It stops working once you create the account. The page is open for four hours. To open it again, choose the server in EC2, then **Instance state** and **Reboot instance**.

## If it fails

The stack says `ROLLBACK_COMPLETE`, and what it made is gone again. Open the **Events** tab and look for the lowest line with `CREATE_FAILED`, because AWS shows the newest first. It says why.

- **Not supported in your requested Availability Zone:** delete the stack and start again. Type one of the zones that the message names in the field **Availability Zone**.
- **You have requested more vCPU capacity:** your account may not have more servers in this region. Ask AWS for more under **Service Quotas**, or choose another region if you see one at the top right.
- **An install step did not work:** delete the stack and start again. Before you create it, open **Stack deployment options** and choose **Disable rollback**. Some accounts call this **Stack failure options** and **Preserve successfully provisioned resources**. When it fails, choose the server in EC2, then **Actions**, **Monitor and troubleshoot** and **Get system log**. The server costs money until you delete the stack.

A failed install can leave an empty copy of the data disk. Look under **Snapshots** in EC2 and [delete it](#delete-it).

## Send email

Invites work at once: pass on the link the LMS shows you. To send them by email, [set up email](email.md) with the mail account you have.

AWS blocks port 25, so use port 587. That works with Google Workspace, Microsoft 365 and most others.

You can also send with Amazon SES. Verify your sender address there and create SMTP credentials. In the LMS choose **Another provider** and enter `email-smtp.us-east-1.amazonaws.com`, with your own region, and port 587. A new SES account is in a sandbox: it only sends to addresses you have verified, and 200 emails a day. Ask AWS for production access before you invite people.

## Backups

A copy of all data is made every day by itself and kept for 14 days: courses, people, files, settings and keys. The copies are under **Snapshots** in EC2, with the name of your stack.

To go back to one, note its **Snapshot ID**. Then change the stack twice. The LMS is closed for about 15 minutes and keeps its address.

1. In CloudFormation, choose the stack, then **Update** and **Use existing template**. Set **Server** to **Removed with its disk**, leave the rest, go on to the end and tick the box about IAM again. AWS makes a last copy of how it is now, so you can come back to it. That one stays until you [delete it](#delete-it), and so does the newest of the daily copies made before.
2. Wait for `UPDATE_COMPLETE`. Update the stack again: set **Server** to **Running** and paste the ID in **Start from a copy**. Leave it there afterwards: AWS refuses later changes to the stack if you empty the field.
3. Wait for `UPDATE_COMPLETE` once more and open your LMS.

If the stack is gone, install the LMS again in the same region and paste the ID in **Start from a copy**. It gets a new address, so old links to it stop working. If you had made the disk bigger, enter that size too.

## Change the server

Each of these is an **Update** of the stack with **Use existing template**.

- **You upgraded to the paid plan at AWS:** choose **Paid plan** here too. The server costs about half as much then. The LMS is closed for a few minutes.
- **More room:** enter a higher number at **Space for courses, files and people, in GB**, then reboot the server in EC2.
- **A new server, with the same data and address:** set **Server** to **Removed**, wait, then set it to **Running**. The version of the LMS stays the same. While the server is removed you only pay for the disk and the address.
- **A terminal on the server:** set **Open a terminal on the server from AWS** to **Yes** and reboot the server. You then find it under **Connect** and **Session Manager** in EC2. The server gets the right to talk to that service, and whoever may use it in your account can do anything on the server.

## Delete it

1. In CloudFormation, choose the stack and then **Delete**. The server, its disk and its address are gone after a few minutes.
2. **The daily copies stay,** and so does a last one that is made now. They cost a little every month. To delete them, open **Snapshots** in EC2, select those with the name of your stack, then choose **Actions** and **Delete snapshot**. After that nothing is left, and it cannot be undone.

## Good to know

- **SCORM and cmi5 courses** work without more settings.
- **The web address** comes from sslip.io, a free service that turns the server's number into a name. It is fine for a trial, but the LMS stops opening if that service stops.

Next: [After the install](after-install.md).
