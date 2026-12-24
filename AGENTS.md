# Agent instructions

## Git workflow

- **Always commit and push directly to `main`.** No feature branches, no pull requests.
- Run `npm test` before every push. Do not push if it fails.
- Every push to `main` deploys `site/` to GitHub Pages (`.github/workflows/pages.yml`).
  Check that the run succeeds: `gh run list --limit 1`.
- If the push is rejected, `git pull --rebase` and push again. Never force-push.

## This repository is public

- Never commit personal data: focus tasks, calendar feeds, tokens, private URLs.
- Personal files live in `local/`, which is gitignored. Keep it that way.

## Layout

- `site/`: the whole deployed app. Plain HTML, CSS and ES modules, with no build step.
  - `lib.js`: pure functions, no DOM. Covered by `test/`.
  - `app.js`: DOM, polling, keyboard.
- `server.mjs`: optional local helper (focus file, calendar, disk, pings). Binds to 127.0.0.1 only.
- `calendar.mjs`: expands an iCalendar feed into today's events.
- `focus.mjs`: the `focus "task"` command.

`site/` must keep working on its own, without the helper. That is how Pages serves it.

## Design rules

- Monospace text on `#0A0A0A`. No icons, charts, animations, transitions or spinners.
- Nothing changes more than once a minute, except in response to the user.
- Status is always a word as well as a colour (`● PASS`, `▲ FAIL`).
- Never show made-up data. If a source fails, say so or show how old the value is.
- Render outside data with `textContent`, never `innerHTML`.
