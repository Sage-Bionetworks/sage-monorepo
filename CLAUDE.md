# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

This is a multi-language Nx monorepo for Sage Bionetworks projects, including TypeScript, Java, Python, and R. It contains multiple applications and libraries related to scientific research, data visualization, and biomedical informatics. The codebase uses Angular, React, Spring Boot, and FastAPI.

## Environment

This project runs inside a pre-built devcontainer (`ghcr.io/sage-bionetworks/sage-monorepo-devcontainer`). All dependencies (Node.js, Java, Python, databases, tools) are pre-installed — no initial setup is required when starting a new session.

## Common Commands

### Nx (TypeScript/Angular/React)

```bash
nx test [project-name]          # run tests for a project
nx lint [project-name]          # lint a project
nx build [project-name]         # build a project
nx affected --target=test       # run tests only for affected projects
nx run-many --target=build      # build all projects
```

### Serving an App (Dev Server)

Most apps require the full stack (databases, APIs, etc.) running before the Angular dev server is useful. The typical workflow:

```bash
# 1. Check if the stack is already running
docker ps

# 2. If not running, start the full stack in detached Docker containers
nx serve-detach <project-name>-apex   # e.g. nx serve-detach model-ad-apex

# 3. Remove the app container so the dev server can take its place
docker rm -f <project-name>-app  # e.g. docker rm -f model-ad-app

# 4. Start the Angular dev server for that app
nx serve <project-name>-app      # e.g. nx serve model-ad-app
```

Skip step 2 if Docker containers for the stack are already running.

### Gradle (Java/Spring Boot)

```bash
# Run from repo root — use project path notation
./gradlew :project-name:test --no-daemon --console=plain
./gradlew :project-name:test --tests "*MyTestClass*" --stacktrace --no-daemon --console=plain
./gradlew :project-name:testUnit --no-daemon --console=plain
./gradlew :project-name:testIntegration --no-daemon --console=plain
```

### Python

```bash
uv sync                   # install dependencies
uv run pytest             # run tests
uv run ruff check         # lint
```

## Architecture

### Structure

- `apps/` — standalone applications (agora, model-ad, bixarena, etc.)
- `libs/` — shared libraries organized by scope (e.g., `libs/agora/`, `libs/bixarena/`)
- `tools/` — build utilities and custom Nx executors
- `gradle/libs.versions.toml` — single source of truth for all Java dependency versions
- `buildSrc/` — Gradle convention plugins applied automatically by project location

### Main Products

| Product      | Description                           | Stack                                  |
| ------------ | ------------------------------------- | -------------------------------------- |
| **agora**    | Alzheimer's disease evidence explorer | Angular, Node.js, Spring Boot, MongoDB |
| **model-ad** | AD model data platform                | Angular, Spring Boot, MongoDB          |
| **qtl**      | QTL analysis explorer                 | Angular, Spring Boot, MongoDB          |
| **bixarena** | Battle arena platform                 | Angular, Spring Boot, Python           |

### OpenAPI-First Workflow

API contracts are defined first in OpenAPI specs. Server stubs and client SDKs (Angular, Java, Python) are generated from these specs. Implement business logic in the generated skeletons — do not hand-edit generated files.

After modifying an API spec, regenerate all dependent clients for that scope:

```bash
nx run-many -t=generate -p=<scope>-*   # e.g. -p=model-ad-*
```

### Dependency Constraints

Module boundaries are enforced via ESLint (`@nx/enforce-module-boundaries`). Scoped libraries can only depend on same-scope or lower-scope libraries:

- `scope:agora` → can use `agora`, `explorers`, `shared`
- `scope:model-ad` → can use `model-ad`, `explorers`, `shared`
- `scope:qtl` → can use `qtl`, `explorers`, `shared`
- `scope:explorers` → can use `explorers`, `global`, `shared`
- `scope:shared` → can only use `shared`

### Gradle Convention Plugins

The root `build.gradle.kts` applies a convention plugin (defined in `buildSrc/`) to each project based on its path:

- `apps/*/` → `sage.spring-boot-application`
- Java libs → `sage.java-library` or `sage.spring-boot-library`

## Import Conventions

Always use the `@sagebionetworks/` path prefix defined in `tsconfig.base.json`:

```typescript
// CORRECT
import { Component } from '@sagebionetworks/agora/ui';

// INCORRECT
import { Component } from '../../../libs/agora/ui';
```

## Project Configuration

Each project has a `project.json` defining targets (build, test, lint, serve, integration-test) and tags:

- `type:feature|service|app|util|db|config|styles|ui`
- `scope:backend|agora|model-ad|bixarena|explorers|qtl|shared`
- `language:typescript|java|python`

Always refer to `package.json` for exact dependency versions when looking up API docs.

## Code Quality

- Write self-documenting code with meaningful names
- Pull magic numbers, repeated strings, and limits into named constants; reference the same constant from both the implementation and its tests so they can't drift.
- Hardcoding is acceptable when there's genuinely no variation yet -- don't over-parameterize prematurely. But hardcode deliberately: be wary of hardcoding data (counts, stats, page content) that a reader would expect to be query- or config-driven, and be ready to say where a value comes from.

## Reuse over duplication

- Before adding a helper, component, or service, check whether one already exists in the relevant scope libs (`libs/agora/`, `libs/explorers/`, `libs/shared/`, etc.) and reuse it.
- If a new component would closely duplicate an existing one, extend the existing component to cover the missing case rather than forking a near-copy.
- Extract repeated style declarations into a shared SCSS class instead of copy-pasting them across component stylesheets.

## Comments

- Default to no comment. Code should be self-explanatory through clear naming and structure; a comment is a last resort for genuinely non-obvious intent -- a subtle invariant, a workaround for external behavior, or a "why this and not the obvious thing" that the code can't express on its own. Never comment to restate what the code does.
- Never write historical-context comments in a refactor -- e.g. `// previously this used X`, `// changed from the old approach`. Once a PR merges, the old behavior lives in git history. Comment what the code does now, not what it used to do.

## Code Review Norms

Recurring expectations from this repo's PR review history. Following them up front avoids review churn.

### Color tokens

Use CSS custom property tokens (e.g., `--color-action-primary`) instead of inline hex values or raw scale names for any color applied in stylesheets or templates.

### New scope completeness

When a new product scope (e.g., a new app) is introduced, update all supporting cross-repo config and documentation files in the same PR: CLAUDE.md scope table, mkdocs.yml nav, CODEOWNERS, release.yml tag patterns, and any relevant CI workflow matrices.

### Verify impact before deleting shared dependencies

Before removing a shared dependency, devcontainer port, or workspace package, confirm it is not consumed by any product or app that the PR author may not be directly familiar with.

### PR hygiene

- When a reviewer points out an issue, apply the fix consistently across every file the change touches -- not just the first instance flagged.
- Don't leave `console.*`, commented-out code, or other dead code in the diff.
- Keep list entries in config and workflow files sorted alphabetically when order is otherwise arbitrary.
- Whenever code is left incomplete or contains a known placeholder, add a TODO comment with the Jira ticket ID tracking the follow-up work.

## Agent Workflow

Unless the developer asks otherwise, agents write every plan as a sequence of commit-sized chunks, then implement one chunk at a time and hand each finished chunk to the developer for review. The developer owns every commit.

- Structure plans as a sequence of commits, split by coherent unit of change (e.g. schema, then regenerated clients, then repository, then UI wiring) and bounded for review readability. Intermediate commits need not build or stand alone, since PRs are squash-merged; don't add throwaway shims just to keep one green.
- After implementing each chunk, verify it, summarize what changed and any deviations from the plan, suggest a one-line commit message in the repo's `type(scope): summary (TICKET-ID)` format with no body or Claude attribution trailer, and stop so the developer can review and request changes before the next chunk.
- Never run `git add`, `git commit`, or `git push`, and never open a PR (e.g. `gh pr create`). A plan's "commit N" names a scope of work, not permission to commit it.
- When creating a branch, base it on the developer's fork, never on `Sage-Bionetworks/sage-monorepo` unless the developer asks. Remote names vary by developer, so check `git remote -v` for the remote pointing at the fork (usually `origin`) rather than assuming. The fork's `main` should be kept in sync with `upstream/main`, so if it's behind, flag it to the developer before branching.
- If a fix falls outside the current chunk's scope, report it and ask rather than folding it in.
- Before adding, updating, or removing a skill in `.claude/skills/`, read `.claude/rules/agent-skills.md`.
- When a chunk changes a `CLAUDE.md` file, a rule in `.claude/rules/`, or a skill authored in `.claude/skills/` (pinned skills are never edited here), run the prompt audit before handing the chunk off. Scope it to the changed files, plus the whole folder of any changed skill (`/claude-api prompt-audit Scope: <paths>`). Don't hand parts of the audit to sub-agents: its rules reach only the session that loads it. Show the developer the report and apply only the edits they accept. In your hand-off summary, say which model ran the audit and which findings were left alone, and why, so they can go in the PR description.
