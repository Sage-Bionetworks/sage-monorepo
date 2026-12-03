import org.gradle.api.GradleException
import org.gradle.api.Project
import org.gradle.api.provider.Provider

/**
 * Reads the image reference from the FROM line of a stub Dockerfile under `buildSrc/`. The stubs
 * build nothing: they hold an image version in a format Dependabot can bump.
 */
fun Project.imageFromStubDockerfile(relativePath: String): Provider<String> {
  val dockerfile = rootProject.layout.projectDirectory.file(relativePath)
  return providers.fileContents(dockerfile).asText.map { contents ->
    contents
      .lineSequence()
      .map { it.trim() }
      .firstOrNull { it.startsWith("FROM ") }
      ?.removePrefix("FROM ")
      ?.trim()
      ?: throw GradleException("No FROM line found in ${dockerfile.asFile}")
  }
}
