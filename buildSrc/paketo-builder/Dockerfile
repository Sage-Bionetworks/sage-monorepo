# Holds the Paketo builder image for the Spring Boot `bootBuildImage` task. No image is built from
# this file: sage.spring-boot-application.gradle.kts reads the image from the FROM line, and the
# Dockerfile format lets Dependabot propose version bumps. Keep a single FROM line pinned to a
# version tag and its multi-platform digest, so a re-pushed tag can't change what builds the images.
FROM paketobuildpacks/builder-noble-java-tiny:0.0.218@sha256:cd34e9cb5f55980b902d9b1c4a354a720b407a512b80caef9e70791b4ab6dbf6
