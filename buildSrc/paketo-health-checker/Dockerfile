# Holds Paketo's health-checker buildpack for the Spring Boot `bootBuildImage` task. No image is
# built from this file: sage.container-health-check.gradle.kts reads the buildpack from the FROM
# line, and the Dockerfile format lets Dependabot propose version bumps. Keep a single FROM line
# pinned to a version tag, not `latest`.
FROM paketobuildpacks/health-checker:2.14.6
