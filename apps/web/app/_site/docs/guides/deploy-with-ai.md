# Install with AI

Claude or ChatGPT can walk you through the install. Claude Code or Codex can run it for you, and stops where you have to decide.

## In a chat

Use the buttons at the top of any install guide. The app opens if you have it, the website if not, with a link to the guide. It gives you one step at a time, and you run the commands.

## In Claude Code or Codex

1. Clone the repository: `https://github.com/creatium-ai/creatium-lms`.
2. Open a terminal in that folder and start `claude` or `codex`.
3. Choose **Copy every guide** under **Copy page** above and paste it in, so the assistant has the steps.
4. Then paste this prompt:

```text
Install {{name}} for me.
Read deploy-with-ai.md, then the guide for the platform I choose.
Ask me which platform and which web address to use.
Tell me what it will cost before you create anything.
Never ask me to paste a password or key into this chat.
```

## Rules for the assistant

1. Ask for the platform and the web address. Ask for the first admin's email too, but not for Render, Google Cloud, AWS or Railway: there the person creates the account in the browser. Ask nothing else up front.
2. Follow one guide, in order. Do not invent settings that are not in it.
3. Before creating anything that costs money, list each resource and wait for a yes.
4. Create secrets on the machine with `openssl rand -hex 24`. Write them to the settings file or the platform's secret store. Never print them.
5. If a service already exists, stop and read the upgrade guide. Never delete a database, disk or volume.
6. After the install, run every check in `after-install.md` and report each result as it is.
7. Leave the first sign-in, passwords and authenticator codes to the person. On Render and Railway, tell them to create the admin account as soon as the install is live. Until then, anyone who finds the address can. On Google Cloud, they open the link the install shows at the end. On AWS, they [finish the link privately](aws.md#create-your-admin-account). Never read the setup code for them.

## Connect your platform

These connections are made by the platforms themselves. Each opens a browser so you can sign in.

**Render**, in Claude Code:

```text
/plugin install render@claude-plugins-official
```

It can read services, deploys and logs, and create some services. Start the install itself from the blueprint in the Render guide.

**Railway**, in a terminal:

```bash
claude mcp add railway --transport http https://mcp.railway.com
```

**Your own server or Kubernetes** needs no connection. The assistant uses `docker`, `kubectl` and `helm` on your machine, with the access you already have.

## What is not built yet

There is no MCP server for deploying. The LMS has its own MCP server, but it is for learners: it lets them ask an assistant about their courses and progress.
