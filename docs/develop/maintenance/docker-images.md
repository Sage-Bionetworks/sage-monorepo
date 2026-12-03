# Docker Base Image Maintenance

## Pin base images by digest

A tag such as `node:22.17.0-alpine3.21` can be moved to different contents by whoever pushes
it. A digest (`sha256:…`) is a hash of the contents and cannot change. Pin every base image with
both, keeping the tag so readers and Dependabot can see the version:

```dockerfile
FROM mirror.gcr.io/node:22.17.0-alpine3.21@sha256:0d722d537f07d5e962b82733cd641cfa1fb868eab8c597ebfc87b8fa0436daa9
```

Use the multi-platform index digest, which covers every CPU architecture the image supports:

```console
docker buildx imagetools inspect mirror.gcr.io/node:22.17.0-alpine3.21
```

Images built locally in this repo (for example `*-base:local` from `bootBuildImage`) have no
registry digest and stay pinned by tag.

## Updates

Dependabot opens PRs that bump the tag and digest together. Add each new Dockerfile directory
to the `docker` entry in `.github/dependabot.yml`.

## Mirrored Docker Hub images

Docker Hub images are pulled through `mirror.gcr.io`, Google's cache of Docker Hub, to avoid
Docker Hub rate limits. The `Verify mirrored image digests` workflow runs
`tools/verify-mirrored-image-digests.sh` on every PR. It fails if a pinned `mirror.gcr.io`
digest does not exist in the same repository on Docker Hub, so a PR cannot bring in contents
the image's publisher never released. Run the script locally to check a change before pushing.
