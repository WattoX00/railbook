# Railbook

A developer to-do list that lives in the browser and saves to a private GitHub repo. It is a static site (Vite, React, TypeScript), so GitHub Pages can host it.

## Deploy to GitHub Pages

1. Create a new repository for the app and push this folder to its `main` branch.
2. In the repo go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The workflow in `.github/workflows/deploy.yml` runs the tests, builds, and publishes. Your app appears at `https://<you>.github.io/<repo>/`.

Asset paths are relative, so no repo name needs to be configured.

## Create the data repo and token

1. Make a separate **private** repository for your data (empty is fine). Do not reuse the app's public repo.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new):
   - **Repository access:** only the data repo, plus any code repos you want to link to tasks.
   - **Data repo permission:** *Contents: Read and write*.
   - **Code repos (optional, for live PR and CI status):** *Pull requests*, *Issues*, *Commit statuses* and *Checks*, all read-only.
3. Open the app, enter `owner/data-repo` and the token.

The token only ever goes to `api.github.com`. With "Stay signed in" on, it is kept in this browser's localStorage; with it off, it lives in sessionStorage and disappears with the tab. Anyone with access to the browser profile can read it, so use a token scoped to just these repos and set an expiry.

## How saving works

- Every edit is stored immediately on the device (localStorage). The app works offline.
- Nothing is sent to GitHub until you press **Save** or **Ctrl/⌘ + S**. One save is one commit, with a message like `railbook: Project: +2 tasks, 1 done`.
- If you try to close or reload the tab with unsaved changes, the browser shows its "Leave site?" prompt. Browsers do not allow a custom Save button in that prompt, so use the Save button first.
- If another device saved in between, Railbook merges the two versions task by task before committing. If the same task was edited in both places, the more recent edit wins.

Data layout in the data repo:

```
railbook/index.json            table order
railbook/tables/<id>.json      one file per table: nodes, tasks, notes, links
```

The files are plain JSON, so history, diffs and restores work with normal git tools.

## Concepts

- **Table**: a project. Each table has its own tasks, nodes, and code repos.
- **Node**: a tag-like group, such as `auth` or `infra`. Nodes can be connected to each other, and filtering by a node can include the nodes connected to it.
- **Task**: has an ID (`T-12`), status (to do, doing, done), due date, nodes, a Markdown description with checklists and code, quick notes, blockers and GitHub links.
- **Progress**: a task's progress comes from its checklist, or its status if it has none. A node's progress is the share of its tasks that are done.

### Views

Today (Doing, overdue, due today), Upcoming (due later), Backlog (no date, not started), Blocked, All open, Done, and Nodes (a graph of how nodes connect).

### Quick capture

```
Fix login redirect #auth @tomorrow ^T-12 !
```

`#name` adds a node (created if new), `@tomorrow` / `@mon` / `@+3d` / `@12-24` set the due date, `^T-12` makes it wait for task 12, `!` starts it right away.

### GitHub links

Paste a PR, issue, commit or branch URL on a task to see its state (open, merged, draft), checks, and branch status. Add code repos in **Table settings** and Railbook also looks through recent PRs, branches and commits for the task's ID (for example a branch named `t-12-fix-login`) and offers to link them. Task panels have buttons to copy a branch name and a `T-12:` commit prefix. When a linked PR is merged, the task offers a one-click Mark done.

## Keyboard shortcuts

Press `?` in the app for the full list. Main ones: `c` capture, `/` search, `g` then `t u b l a d n` to switch view, `j` `k` to move, `Enter` to open, `x` to complete, `s` to cycle status, `e` to edit the description, `t m w 0` to set the due date, `Ctrl/⌘ S` to save.

## Develop

```
npm install
npm run dev        # local dev server
npm test           # unit tests for parsing, merging, dependencies, views
npm run build      # type-check and build into dist/
```
# railbook
