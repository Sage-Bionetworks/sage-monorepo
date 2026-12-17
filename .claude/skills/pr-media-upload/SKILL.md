---
name: pr-media-upload
description: >
  Capture screenshots and videos of a change and upload them into a GitHub pull request (PR)
  description with `gh --attach`, so images show inline and videos play on the PR page. Use only
  when the user asks to capture, attach, add, embed or upload screenshots, images, recordings or
  videos to a PR. Don't use it just because a PR changes UI, or for media that goes somewhere other
  than a PR, such as a Jira ticket or the docs site.
---

# PR media upload

`gh` uploads PR media itself with `--attach`, using the developer's existing `gh` login. It replaces each local file reference in the body with the uploaded link. Never ask for, store or reuse any other credential, such as a browser cookie or a token.

The `gh` skill's "Attaching images and videos" section documents the flag itself: supported file types, the 50-file limit, `#alt` text, path resolution, when `gh` rewrites a reference or appends the file instead, how videos are written, access rules and partial failures. This skill covers the workflow around it, and the behavior found by testing on `gh` 2.103.2.

## Requirements

- `gh` 2.103.2 or later (`gh --version`), the version in the devcontainer and the one this flow was tested on. If it's older, stop and ask the user to upgrade.
- Write access to the repository the PR is opened against. For a PR from a fork, that is the upstream repository.
- Run every `gh` command from the repository root.
- For videos, Playwright 1.64 or later (`@playwright/test` in `package.json`), for `page.screencast` and its cursor.

## Before you capture

Anyone with the link can open media uploaded to a public repository, and removing the link from the PR doesn't delete the file. Capture only what is safe to publish: no secrets, tokens, personal data or real participant data, and no signed-in pages of other tools. Use local or test data.

## 1. Capture

- Use screenshots (`.png`) for static UI and videos (`.webm`) for interactions and animations. Don't use GIFs: they're larger than a `.webm` of the same clip.
- Capture at 1:1 scale, so the PR shows the UI at the size people see it. Keep Playwright's default `deviceScaleFactor` of 1. GitHub shows an image at its width in pixels, so a 2x capture looks twice as big. Zoom in only when a detail is too small to see at 1:1, and say so in the caption.
- Save the files you will attach in `tmp/pr-description/<TICKET>-media/` (`tmp/` is gitignored), numbered in the order they appear in the body: `1-selected-row.png`, `2-row-switch.webm`. Keep capture scripts in a separate folder, such as `tmp/pr-description/<TICKET>-capture/`.
- Name files with letters, numbers, `.`, `-` and `_` only. A space breaks the reference, and a colon (as in a timestamp) can be read as a URL scheme.
- File names are public. GitHub shows a video's file name in its player, so keep names descriptive, with nothing private in them.
- Keep images under 10 MiB and videos under 100 MiB.
- Attach only files you captured for this PR. `gh` checks the type by file extension alone, and it follows symlinks.
- If the app reports errors to a tracker such as Sentry, block the tracker's ingest host before the first navigation. Otherwise a capture against a local stack can create real issues.

Run a capture script from the repository root with `node`, so `@playwright/test` resolves from the root `node_modules`. If the browser is missing, run `npx playwright install chromium`.

```js
import { chromium, expect } from '@playwright/test';

const mediaDir = 'tmp/pr-description/EX-123-media';
const viewport = { width: 1600, height: 1200 };

const browser = await chromium.launch();
const context = await browser.newContext({ viewport });
await context.route(
  (url) => url.hostname.includes('sentry'),
  (route) => route.fulfill({ status: 200, body: '{}' }),
);

const page = await context.newPage();
await page.goto('http://localhost:8000/comparison/eqtl');
await expect(page.getByText('381', { exact: true })).toBeVisible();
await expect(page.locator('explorers-loading-icon')).toHaveCount(0, { timeout: 30_000 });
await page.keyboard.press('Escape');
await expect(page.getByRole('dialog')).toBeHidden();

await page.screencast.start({ path: `${mediaDir}/1-cell-class-filter.webm`, size: viewport });
await page.screencast.showActions({ cursor: 'pointer', style: { title: 'display: none' } });
await page.getByRole('button', { name: 'Filter Results' }).click();
await page.getByRole('button', { name: 'open Cell Class filter options' }).click();
await page.getByRole('checkbox', { name: 'Astrocyte', exact: true }).click();
await page.getByRole('button', { name: 'close' }).filter({ visible: true }).first().click();
await expect(page.getByText('191', { exact: true })).toBeVisible();
await page.mouse.move(viewport.width / 2, viewport.height - 40);
await page.waitForTimeout(1000);
await page.screencast.stop();

await page.screencast.hideActions();
await page.screenshot({ path: `${mediaDir}/2-astrocyte-results.png` });
await browser.close();
```

- `screencast.start()` records only what happens after it, so get the page ready first. Wait for the data and for loading spinners to clear (in the explorer apps, the spinner is `explorers-loading-icon`, which has no role), and close any tutorial or dialog. The video then opens on the first action, with nothing to trim.
- Close a dialog with Escape when it supports that. Clicking its Close button leaves the mouse over the page behind it, and the hover highlight under that spot shows in the first frames, even after a `mouse.move()`.
- `showActions` draws a cursor that moves to each element before `click()` or `hover()` acts on it, and follows `mouse.move()`, so ordinary locator calls show the cursor. Headless browsers draw no pointer without it.
- `style: { title: 'display: none' }` hides the caption Playwright otherwise draws with each action's locator code.
- The cursor stays on the page after `screencast.stop()`, and screenshots include it. Call `page.screencast.hideActions()` before taking stills.
- Pick a viewport big enough for everything the video shows: wide enough that the header doesn't collapse into a menu button, and tall enough that the page doesn't scroll. A `locator.screenshot()` taken during a recording scrolls the page.
- The video is written when `screencast.stop()` resolves. Before you stop, wait for the last action's result with a web-first assertion, move the mouse off hover-sensitive elements, and hold the frame for a second, so viewers see the outcome.

## 2. Reference each file in the body

Write the body to a file. The pr-description skill writes it to `tmp/pr-description/<TICKET>.md`. Reference each media file with an inline Markdown image whose path is exactly the path you will pass to `--attach`, relative to the repository root:

```markdown
**Selected row in the sidebar**

![Sidebar with the APOE row selected](tmp/pr-description/EX-123-media/1-selected-row.png)

**Switching rows**

![Switching rows](tmp/pr-description/EX-123-media/2-row-switch.webm)
```

- Put a bold caption above each file. A video keeps no alt text, so its caption is its only description.
- Leave a blank line above and below every media line. A video becomes a player only when it is a paragraph on its own. A media line directly above a `---` line turns into a heading.
- Images work in table cells, such as the before and after table in a PR template. A video in a table cell becomes a link, which GitHub still shows as a player when the cell holds only that video.
- `gh` rewrites only Markdown references. Three kinds of references stay as local paths and show up broken: `<img src="…">` tags, references inside code, and Markdown on the lines right after an HTML tag such as `<details>`, `<summary>` or `<p align="center">`. Leave a blank line between an HTML tag and a media line.
- Reference every file you attach, so each one lands where you put it.

## 3. Check before uploading

`--attach` has no dry run, and an uploaded file can't be deleted. List the media paths the body references:

```bash
grep -o 'tmp/pr-description/<TICKET>-media/[A-Za-z0-9._-]*' tmp/pr-description/<TICKET>.md | sort
```

The list must match your `--attach` paths exactly, one to one.

## 4. Upload

Before you push a branch, open a PR or upload files, ask the developer and wait for their answer. Show them the PR you'll create or edit, and each file you'll attach, so they can look at the captures first. An upload is public and can't be deleted. Skip the question for any of these steps the developer has said to do without asking, in this conversation or in their own standing instructions (such as a personal `CLAUDE.md` or `AGENTS.md`).

For a new PR, add your usual flags (such as `--draft`):

```bash
gh pr create --title "<title>" --body-file tmp/pr-description/<TICKET>.md \
  --attach tmp/pr-description/<TICKET>-media/1-selected-row.png \
  --attach tmp/pr-description/<TICKET>-media/2-row-switch.webm
```

`gh` opens the PR against the default repository and uploads the files there. That is the one set with `gh repo set-default` (check with `gh repo set-default --view`). Without it, `gh` prefers a remote named `upstream`. Pass `--repo <owner>/<repo>` when that isn't the repository you want.

For an existing PR, use its URL so `gh` can't pick the wrong repository. Start from the live body, so other people's edits and earlier uploads survive:

```bash
body="$(gh pr view <pr-url> --json body --jq .body)" && printf '%s' "$body" > tmp/pr-description/<TICKET>.md
# Edit the file: add references, or point one upload back at the new local file.
gh pr edit <pr-url> --body-file tmp/pr-description/<TICKET>.md \
  --attach tmp/pr-description/<TICKET>-media/1-selected-row.png
```

- If the read fails, stop and don't run `gh pr edit`. The `&&` skips writing the file, so the file doesn't hold the live body. Editing from it would replace the description and its earlier uploads.
- `$(…)` drops the newline `--jq` adds, and `printf '%s'` doesn't add one back, so repeated edits don't pile up blank lines.
- To replace an image, change its `https://github.com/user-attachments/assets/…` link back to the new file's local path, and attach only that file. The other uploaded links stay as they are.
- To replace a video, replace its whole link line with `![caption](<new video path>)`, in a paragraph of its own. An uploaded video is a bare link on its own line, not an image reference.
- `gh pr edit --body-file` replaces the whole description, so an edit someone makes between your `view` and your `edit` is lost. Run the two back to back.
- `gh` prints nothing while it uploads. Videos can take a while, so don't treat the pause as a hang.

## 5. Verify

Read the body back with `gh pr view <pr-url> --json body --jq .body` and check that:

- the media folder name (such as `<TICKET>-media/`) no longer appears;
- no `vscode-remote://` link is left (dragging files in from VS Code leaves one, so remove any you find);
- each attached file has one `https://github.com/user-attachments/assets/…` link, where you referenced it.

Report each file with its link.

## When it fails

`gh` checks every file (path, type, size, count, duplicates) before it pushes, uploads or changes anything. If it reports a file problem, fix it and rerun.

Otherwise, judge the result by the exit code and the PR body, not by stderr. Newer `gh` versions print hints and warnings to stderr even when everything worked.

1. Find out whether the PR exists. After `gh pr create`, a URL on stdout means it does. With no URL, check `gh pr list --head <branch>`.
2. If it exists, read its live body. Each reference that still shows a local path is a file that didn't upload. Attach those files again with `gh pr edit <pr-url> --attach <path>`, with no body flag. Without one, `gh` starts from the PR's current body and rewrites only those references, so the rest of the body stays as it is. Don't rerun `gh pr create`: it fails because the PR already exists.
3. If it doesn't exist, fix the cause and rerun `gh pr create`.

What the errors mean:

- `attaching files requires write access to the repository`: tell the user. Don't work around it.
- `could not determine which repository to attach files to`: `gh` resolved the wrong repository. Check `--repo` and `GH_REPO`.
- `error connecting to uploads.github.com`: `gh` couldn't reach GitHub's upload host. Files that uploaded before the error are kept, so recover with the steps above and attach only the references that still show a local path. A sandbox has to allow `uploads.github.com` as well as `api.github.com`.

Fallback: give the user the media folder path, and ask them to drag each file onto the PR page. In VS Code, they download the files from the Explorer first (right-click, then Download). Dragging straight from VS Code inserts a broken `vscode-remote://` link.

## Privacy and telemetry

- GitHub receives each file's bytes, name and type, and the repository ID. It doesn't receive the local folder path.
- For an `--attach` run, `gh` telemetry sends counts and flag names, plus a device ID, the OS, the `gh` version and the detected coding agent. It sends no file names, paths or flag values. To opt out, set `GH_TELEMETRY=0` or `DO_NOT_TRACK=1`, or run `gh config set telemetry disabled` (without `-h`).
- Opting out doesn't hide which coding agent ran `gh`. `gh` names it in the User-Agent of every API request, uploads included.
