# Holds the Paketo builder image for the Spring Boot `bootBuildImage` task. No image is built from
# this file: sage.spring-boot-application.gradle.kts reads the image from the FROM line, and the
# Dockerfile format lets Dependabot propose version bumps. Keep a single FROM line pinned to a
# version tag and its multi-platform digest, so a re-pushed tag can't change what builds the images.
FROM paketobuildpacks/builder-noble-java-tiny:0.0.232@sha256:1277778363610a2296c7cb9aadb3e4b83b5faccd827ce5c4da0409c5673d7622
