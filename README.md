# Railbook

A local-first developer to-do list that lives in your browser and syncs to a private GitHub repository. Built as a static site (Vite, React, TypeScript) ready for GitHub Pages.

> [!IMPORTANT]
> **Manual Saving Required:** Edits save locally to your browser immediately (allowing offline use), **but nothing syncs to GitHub until you press Save or `Ctrl/⌘ + S`.** Always save before closing your tab. (If multiple devices save out of sync, Railbook automatically merges changes task-by-task, with the newest edit winning.)

---

## Setup & Authentication

Railbook stores your tasks as plain JSON files (`railbook/index.json` and `railbook/tables/<id>.json`) inside a private GitHub repository.

### Step 1: Create a Data Repository
1. Go to GitHub and create a **new, empty, private repository** (e.g., `railbook-data`).

### Step 2: Generate a Fine-Grained Token
1. Open [GitHub Fine-Grained Personal Access Tokens](https://github.com/settings/personal-access-tokens/new).
2. Give the token a name, set an expiration date, and configure access:
   * **Repository access:** Select **Only select repositories**, then choose your new data repo (plus any code repos you want to link to tasks).
   * **Permissions (Data Repo):** Set **Contents** to `Read and write`.
   * **Permissions (Code Repos — Optional):** For live PR and CI status badges, set **Pull requests**, **Issues**, **Commit statuses**, and **Checks** to `Read-only`.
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

```

| Prefix | Action | Examples |
| --- | --- | --- |
| `#name` | Assign to a node/tag (auto-created if new) | `#auth`, `#infra` |
| `@date` | Set due date | `@today`, `@tomorrow`, `@mon`, `@+3d`, `@+2w`, `@12-24`, `@2026-12-24` |
| `^T-12` | Set blocker (waits for task 12) | `^T-12`, `^12` |
| `^^` | Chain blocker (waits for the task right above it) | `^^` |
| `!` | Start immediately (sets status to **Doing**) | `!` |
| `*N` | Repeat task $N$ times (up to 200) | `*30` |
| `~freq` | Space out `*N` copies consecutively (requires `@date`) | `~daily`, `~weekdays`, `~weekly`, `~monthly` |
| `{n}` | Insert copy index into title | `"Day {n}"` $\rightarrow$ `Day 1`, `Day 2` |

### Repeating Tasks

Use `*N` in the capture bar (e.g., `Daily review #ops *30 ~daily @today`) or press `r` on an existing task to duplicate it. Copies inherit descriptions and nodes, reset checklists, and strip comments/links. Add `^^` (or toggle **Lock them in order**) to make each copy block the next.

### Bulk Add

Open **Bulk add tasks** from the table menu or capture bar to paste multiple lines at once. Indent lines by two spaces to attach Markdown descriptions or checklists:

```text
Set up CI #infra @tomorrow !
  - [ ] pick a runner
  - [ ] cache dependencies
Ship the login page #app @2026-12-24 ^^
Daily review #ops *14 ~weekdays @monday

```

---

## AI Prompt Template

Paste this prompt into any AI chatbot, describe your project at the bottom, and paste the output directly into Railbook's **Bulk add** dialog (also available via **Copy instructions for a chatbot** in the app):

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

---

## GitHub Integration & Shortcuts

* **GitHub Links:** Paste any PR, issue, commit, or branch URL into a task to track live status and CI checks. Configure code repositories in **Table settings** to auto-detect branches/commits matching task IDs (e.g., `t-12-fix-login`) and enable one-click completion when PRs merge.
* **Keyboard Shortcuts** *(press `?` in-app for all)*:
* **Navigation:** `c` Capture · `/` Search · `g` + `t u b l a d n` Switch view
* **Task Actions:** `j` / `k` Move · `Enter` Open · `x` Complete · `s` Cycle status · `e` Edit description · `r` Repeat · `t m w 0` Set due date
* **Sync:** `Ctrl/⌘ + S` Save to GitHub
