# Security & Compliance

## Approving Explorer e2e Runs for Fork PRs

The Explorer end-to-end (e2e) tests in `.github/workflows/e2e-explorers.yaml` run on pull requests
(PRs) from forks with the `SYNAPSE_AUTH_TOKEN` secret. Some of these runs wait for approval first.
Approving a run lets the PR's code read the token, so review the code before you approve.

### When a Run Waits for Approval

A fork PR's e2e job waits in its `agora-pr`, `model-ad-pr` or `qtl-pr` environment unless all of
these are true:

- The PR comes from its author's own fork.
- The author has write access to this repository.
- The user who started the run has write access. This is the user who opened, reopened or pushed
  to the PR, or marked it ready for review.

When all three are true, the job runs in the `agora`, `model-ad` or `qtl` environment without
approval. Runs that skip approval trust every commit on the PR's branch, so don't give any other
person or app push access to your fork.

Members of the `explorers-dev` team can approve. When a PR's runs wait for approval, each push to it
starts a new run that needs its own approval.

### What an Approved Run Executes

The workflow files in `.github/workflows/` always come from `main`. Every other file in the
repository comes from the PR, including:

- the composite actions in `.github/actions/`
- the dev container in `.devcontainer/` and `dev-env.sh`
- scripts in `tools/`, `package.json` scripts and Nx targets in `project.json` files
- Dockerfiles and anything under `docker/`
- dependency versions, such as `pnpm-lock.yaml`, `uv.lock` files and `gradle/libs.versions.toml`
- the explorer's app, API, data loader and e2e tests

Any of this code can read the token. That includes the job for an explorer the PR doesn't change,
because that job still sets up the dev container from the PR.

### Before You Approve

1. Read the whole diff, not only the app code. Check every file in the list above.
2. Reject the run if the diff does any of these:
   - sends data to a host the tests don't need
   - reads environment variables, `.env` files or secrets it doesn't need
   - adds or bumps a dependency you can't check
   - adds code you can't read, such as minified or obfuscated code or binary files
3. Check that the commit shown on the run's page is the latest commit you reviewed. If someone
   pushes while you review, the run waiting for you is for their newer commit.
4. Open the run from the PR's checks, select **Review deployments**, select the environments, and
   choose **Approve and deploy**.

If you're not sure about a change, reject the run and ask the author about it. You can approve a
later run once the change is clear.
