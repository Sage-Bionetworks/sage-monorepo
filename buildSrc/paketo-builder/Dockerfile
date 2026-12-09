# Holds the Paketo builder image for the Spring Boot `bootBuildImage` task. No image is built from
# this file: sage.spring-boot-application.gradle.kts reads the image from the FROM line, and the
# Dockerfile format lets Dependabot propose version bumps. Keep a single FROM line pinned to a
# version tag and its multi-platform digest, so a re-pushed tag can't change what builds the images.
FROM paketobuildpacks/builder-noble-java-tiny:0.0.227@sha256:0f0f579dc8d5aacdb93694e95eb9bb11f7b8441c0ff6e36137a82d3e104ed909
