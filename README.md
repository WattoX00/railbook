# [Railbook](https://wattox00.github.io/railbook/)

[![Live Site](https://img.shields.io/badge/live-wattox00.github.io%2Frailbook-38bdf8?style=for-the-badge)](https://wattox00.github.io/railbook)
[![License](https://img.shields.io/github/license/wattox00/railbook?style=for-the-badge)](https://github.com/WattoX00/railbook/blob/main/LICENSE)
![Deploy](https://img.shields.io/github/actions/workflow/status/WattoX00/railbook/deploy.yml?style=for-the-badge&label=deploy)

A local-first developer to-do list that lives in your browser and syncs to a private GitHub repository. Built as a static site (Vite, React, TypeScript) ready for GitHub Pages.

> [!IMPORTANT]
> **Manual Saving Required:** Edits save locally to your browser immediately (allowing offline use), **but nothing syncs to GitHub until you press Save or `Ctrl/⌘ + S`.** Always save before closing your tab. (If multiple devices save out of sync, Railbook automatically merges changes task-by-task, with the newest edit winning.)

---

## Setup & Authentication

Railbook stores your tasks as plain JSON files (`railbook/index.json` and `railbook/tables/<id>.json`) inside a private GitHub repository.

### Step 1: Create a Data Repository
1. Go to GitHub and create a **new, empty, private repository** (e.g., `railbook-data`).
2. *Do not reuse the public repository hosting the Railbook app.*

### Step 2: Generate a Fine-Grained Token
1. Open [GitHub Fine-Grained Personal Access Tokens](https://github.com/settings/personal-access-tokens/new).
2. Give the token a name, set an expiration date, and configure access:
   - **Repository access:** Select **Only select repositories**, then choose your new data repo (plus any code repos you want to link to tasks).
   - **Permissions (Data Repo):** Set **Contents** to `Read and write`.
   - **Permissions (Code Repos — Optional):** For live PR and CI status badges, set **Pull requests**, **Issues**, **Commit statuses**, and **Checks** to `Read-only`.
3. Click **Generate token** and copy it.

### Step 3: Connect
Open Railbook, enter `your-username/railbook-data`, and paste your token.

> [!NOTE]
> **Security:** Your token is only ever sent directly to `api.github.com`. Enabling *"Stay signed in"* stores it in `localStorage`; leaving it unchecked stores it in `sessionStorage` (cleared when the tab closes).

---

## Quick Capture & Commands

Type directly into the capture bar to add tasks. Anything without a prefix becomes the task title.

```text
Fix login redirect #auth @tomorrow ^T-12 !
PrefixActionExamples#nameAssign to a node/tag (auto-created if new)#auth, #infra@dateSet due date@today, @tomorrow, @mon, @+3d, @+2w, @12-24, @2026-12-24^T-12Set blocker (waits for task 12)^T-12, ^12^^Chain blocker (waits for the task right above it)^^!Start immediately (sets status to Doing)!*NRepeat task $N$ times (up to 200)*30~freqSpace out *N copies consecutively (requires @date)~daily, ~weekdays, ~weekly, ~monthly{n}Insert copy index into title"Day {n}" $\rightarrow$ Day 1, Day 2Repeating TasksUse *N in the capture bar (e.g., Daily review #ops *30 ~daily @today) or press r on an existing task to duplicate it. Copies inherit descriptions and nodes, reset checklists, and strip comments/links. Add ^^ (or toggle Lock them in order) to make each copy block the next.Bulk AddOpen Bulk add tasks from the table menu or capture bar to paste multiple lines at once. Indent lines by two spaces to attach Markdown descriptions or checklists:PlaintextSet up CI #infra @tomorrow !
  - [ ] pick a runner
  - [ ] cache dependencies
Ship the login page #app @2026-12-24 ^^
Daily review #ops *14 ~weekdays @monday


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
