import org.springframework.boot.gradle.tasks.bundling.BootBuildImage

// Adds Paketo's health-checker buildpack to the image built by `bootBuildImage`. Buildpack images
// have no shell, curl or wget, so its binary, `/workspace/health-check`, is what a container health
// check runs. It reads the port and path from the THC_PORT and THC_PATH environment variables,
// which each project's Dockerfile sets.

plugins {
  id("org.springframework.boot")
}

val healthCheckerBuildpack =
  imageFromStubDockerfile("buildSrc/paketo-health-checker/Dockerfile").map { "docker://$it" }

tasks.named<BootBuildImage>("bootBuildImage") {
  // Setting `buildpacks` replaces the builder's default order, so the Java buildpack is listed too.
  buildpacks.add("urn:cnb:builder:paketo-buildpacks/java")
  buildpacks.add(healthCheckerBuildpack)
  environment.put("BP_HEALTH_CHECKER_ENABLED", "true")
}
