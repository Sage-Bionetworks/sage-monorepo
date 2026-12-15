---
paths:
  - .claude/skills/**
  - .prettierignore
  - skills-lock.json
---

# Agent Skills

Skills live in `.claude/skills/<name>/` and come in two kinds:

- **Authored** skills are written and maintained in this repo (e.g. `ct-repository`, `weekly-update`).
- **Pinned** skills are copied from a source repo with the [`skills` CLI](https://github.com/vercel-labs/skills), which records each one's source, commit, and content hash in `skills-lock.json`.

## Where skills come from

| Layer    | Location                                                                                                        | Maintained by                                                      |
| -------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Team     | [`Sage-Bionetworks/web-dev-agent-plugins`](https://github.com/Sage-Bionetworks/web-dev-agent-plugins) (private) | Web Engineering, shared by the Explorers and Synapse teams         |
| Repo     | `.claude/skills/<name>/`                                                                                        | This repo: authored here, or pinned from the team repo or upstream |
| Personal | `~/.claude/skills/<name>/`                                                                                      | Each developer. Overrides a project skill with the same name       |

## Choosing a source

1. Check the team repo first, including its open PRs. If it has a skill that fits this repo, pin it from there under the team's name. Also pin the companion skills its README lists (e.g. `grill-me` needs `grilling`).
2. If the team repo has no skill that fits, pin one straight from its upstream source, or author one in this repo.
3. Pinning team skills is optional; pin only the ones that fit this repo. If a skill authored here would help the other team too, propose it to the team repo.

## Authoring a skill

Create `.claude/skills/<name>/SKILL.md`. The `skill-creator` plugin, enabled in `.claude/settings.json`, can draft and test it. Authored skills get no lock entry and no `.prettierignore` line.

## Adding a pinned skill

```sh
pnpx skills@1.11.0 add <owner>/<repo> --skill <name> -a claude-code --copy -y
```

- `-a claude-code --copy` writes real files to `.claude/skills/<name>/`, with no `.agents/` folder and no symlinks.
- Leave `@<ref>` off the source. A ref is recorded in the lock, and `update` never moves the skill past it.
- The team repo is private, so pinning from it needs read access through `gh auth login`. Using a skill that's already committed needs no access.
- Add `.claude/skills/<name>` to the "Skills pinned in skills-lock.json" section of `.prettierignore`. Otherwise the pre-commit Prettier step rewrites the skill's quotes, and its files stop matching the lock hash.

Every command here uses the same exact CLI version. When you bump it, change all of them.

## Updating

```sh
pnpx skills@1.11.0 check
pnpx skills@1.11.0 update -p -y <name>
```

`check` is read-only. It exits 1 when a pinned skill has an update at its source or its files differ from the lock. `update` moves the skill to the latest commit at its source, so review the diff. Never pass `--discover`: it installs every skill in the source repo.

## Removing

```sh
pnpx skills@1.11.0 remove <name> -y
```

This deletes the skill folder and its lock entry. Delete its `.prettierignore` line too.

## Rules

- Never edit a pinned skill's files. Its lock hash means "identical to the source", and `check` reports any edit. To change one, contribute to its source, or author a skill in this repo under a different name.
- Never edit `skills-lock.json` directly. The CLI rewrites it, with its keys sorted alphabetically, on every add, update, and remove.
- `pnpx skills@1.11.0 list` shows each pinned skill's source repo, marks it `modified` when its files differ from the lock, and shows `untracked` for skills authored here.
