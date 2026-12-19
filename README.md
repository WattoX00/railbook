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

Today (Doing, overdue, due today), Upcoming (due later), Backlog (no date, not started), Blocked, All open, Done, and Nodes.

**All open** is grouped by due date (Overdue, Today, Next 7 days, Later, No due date). A task that waits for another sits directly under the task that blocks it, joined by a line, so a chain such as build, test, release reads top to bottom. A chain is placed where its earliest due date falls.

**Nodes** shows how nodes connect. Drag a node to move it (or focus it and use the arrow keys; Shift moves further). Positions are saved with the table, and **Reset layout** puts them back in a circle.

**Search** looks at every task in the table, finished ones too, and at titles, descriptions, comments, node names, due dates and GitHub links. It ignores the current view and node filter, so you can find a task from anywhere.

### Quick capture

```
Fix login redirect #auth @tomorrow ^T-12 !
```

| Prefix | Meaning |
| --- | --- |
| `#name` | put the task in a node (created if new) |
| `@date` | due date: `@today` `@tomorrow` `@mon` `@+3d` `@+2w` `@12-24` `@2026-12-24` |
| `^T-12` | waits for task 12 (also `^12`) |
| `^^` | waits for the task created just before this one |
| `!` | start right away (Doing) |
| `*30` | make 30 copies (up to 200) |
| `~daily` | with `*N`: copies get consecutive due dates. Also `~weekdays` `~weekly` `~monthly` |
| `{n}` | in the title: replaced by the copy number |

Anything that is not a prefix stays in the title. Pasting several lines into the capture bar adds one task per line.

### Repeat tasks

Need 30 of the same task? Either type it once with `*30`:

```
Daily review #ops *30 ~daily @today
```

which creates `Daily review (1/30)` to `(30/30)`, due on 30 consecutive days, with new T-numbers. Or open any task and press `r` (or **Repeat**) to copy it: the copies get the same description and nodes, checklists start unticked, and comments and GitHub links are not copied. The dialog previews every copy before you add it.

Copies are independent by default. To lock them in order, tick **Lock them in order** in the dialog, or add `^^` to the capture line: each copy then waits for the one before it, and the first waits for the task before it (the source task, or the newest task).

### Bulk add

**Bulk add tasks** (in the table menu, or the button in the capture bar) takes one task per line in the same syntax. Lines indented under a task become its Markdown description, and each line can use `^^` to wait for the line above it:

```
Set up CI #infra @tomorrow !
  - [ ] pick a runner
  - [ ] cache dependencies
Ship the login page #app @2026-12-24 ^^
Daily review #ops *14 ~weekdays @monday
```

## Prefix summary for an AI chatbot

Copy everything in the box, paste it into a chatbot, and describe your project after "My project:". Paste the answer into **Bulk add**. The same text is behind **Copy instructions for a chatbot** in the Bulk add dialog.

```text
You help me write task lists for Railbook, a to-do app. Reply with a plain-text list that I can paste into Railbook's "Bulk add". Rules:

- One task per line. A leading "- " is fine, numbering is not needed.
- Options can go anywhere in the line, separated by spaces:
  #name      put the task in a node (a topic or area, like #backend). Short, no spaces.
  @date      due date: @today, @tomorrow, @mon, @+3d, @+2w, @12-24 or @2026-12-24
  ^^         the task waits for the task on the line above it
  ^T-12      the task waits for existing task number 12
  !          already in progress
  *30        create 30 copies of this line (up to 200)
  ~daily     with *N: copies get consecutive due dates. Also ~weekdays, ~weekly, ~monthly. Needs @date for the first day.
  {n}        in the title: replaced by the copy number ("Day {n}" gives Day 1, Day 2, ...)
- A description is optional. Indent extra lines under a task by two spaces. It is Markdown, so checklists ("- [ ] step") and code blocks work.
- A line that starts with "# " is a heading and is ignored.
- Reply with the list only: no explanations and no code fences around it.

Example:
Set up CI #infra @tomorrow !
  - [ ] pick a runner
  - [ ] cache dependencies
Ship the login page #app @2026-12-24 ^^
Daily review #ops *14 ~weekdays @monday
  - [ ] check inbox
  - [ ] plan the day

My project:
```

### GitHub links

Paste a PR, issue, commit or branch URL on a task to see its state (open, merged, draft), checks, and branch status. Add code repos in **Table settings** and Railbook also looks through recent PRs, branches and commits for the task's ID (for example a branch named `t-12-fix-login`) and offers to link them. Task panels have buttons to copy a branch name and a `T-12:` commit prefix. When a linked PR is merged, the task offers a one-click Mark done.

## Keyboard shortcuts

Press `?` in the app for the full list. Main ones: `c` capture, `/` search, `g` then `t u b l a d n` to switch view, `j` `k` to move, `Enter` to open, `x` to complete, `s` to cycle status, `e` to edit the description, `r` to repeat, `t m w 0` to set the due date, `Ctrl/⌘ S` to save.

## Develop

```
npm install
npm run dev        # local dev server
npm test           # unit tests for parsing, merging, dependencies, views
npm run build      # type-check and build into dist/
```
