# Holds the Paketo builder image for the Spring Boot `bootBuildImage` task. No image is built from
# this file: sage.spring-boot-application.gradle.kts reads the image from the FROM line, and the
# Dockerfile format lets Dependabot propose version bumps. Keep a single FROM line pinned to a
# version tag and its multi-platform digest, so a re-pushed tag can't change what builds the images.
FROM paketobuildpacks/builder-noble-java-tiny:0.0.248@sha256:9b58424fd8da6280bd647797a7cfc7c7640b317b3268038fec4d2a15fcf6d753
