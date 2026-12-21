# Holds the Paketo builder image for the Spring Boot `bootBuildImage` task. No image is built from
# this file: sage.spring-boot-application.gradle.kts reads the image from the FROM line, and the
# Dockerfile format lets Dependabot propose version bumps. Keep a single FROM line pinned to a
# version tag and its multi-platform digest, so a re-pushed tag can't change what builds the images.
FROM paketobuildpacks/builder-noble-java-tiny:0.0.244@sha256:4cc38cf775a528425320c143676515c1b381edff350764abc19860ca47910984
