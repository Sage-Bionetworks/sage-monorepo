# Holds Paketo's health-checker buildpack for the Spring Boot `bootBuildImage` task. No image is
# built from this file: sage.container-health-check.gradle.kts reads the buildpack from the FROM
# line, and the Dockerfile format lets Dependabot propose version bumps. Keep a single FROM line
# pinned to a version tag and its multi-platform digest, so a re-pushed tag can't change what goes
# into the API images.
FROM paketobuildpacks/health-checker:2.14.6@sha256:556692578e02d62067485904f66505baf76869d0ea23f1e819936d46d0f37459
