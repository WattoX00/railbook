/**
 * Paste this into any AI chatbot, then describe your project. The reply can go straight into
 * Railbook's "Bulk add". The same text is in README.md (a test keeps them identical).
 */
export const AI_GUIDE = `You help me write task lists for Railbook, a to-do app. Reply with a plain-text list that I can paste into Railbook's "Bulk add". Rules:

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

My project:`;
