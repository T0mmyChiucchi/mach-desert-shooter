---
trigger: always_on
---
# GitHub Issue & Pull Request Workflow Rules

- Use the GitHub CLI (`gh`) for all issue and pull request operations.
- NEVER commit or push directly to `main`.
- Every coding task must correspond to a GitHub Issue. If the user asks for work without an issue number, create the issue first with `gh issue create` (or ask if unsure), then work on it.
- Before making changes, ensure you branch off an up-to-date `main` (`git fetch origin && git checkout -b <type>/<issue-number>-<short-slug> origin/main`, using types `feat`, `fix`, `refactor`, `chore`, or `tune`).
- Use clear Conventional Commits (`feat:`, `fix:`, `refactor:`, `chore:`) and keep PRs focused on a single issue.
- Before pushing and opening a PR, pass all checks in `.agents/rules/verification.md` (`npm run build` and the `src/domain/` import check).
- Open Pull Requests with `gh pr create` including a short summary, a `Closes #<issue-number>` line, and Desktop + Mobile testing notes.
- NEVER merge a Pull Request (`gh pr merge` is forbidden). Stop after opening the PR and give me the PR URL so I can review and merge it myself on GitHub.
