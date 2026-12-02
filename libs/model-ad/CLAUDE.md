# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

`libs/model-ad/` is a collection of Angular libraries for the Model-AD data platform, a Sage Bionetworks tool for exploring Alzheimer's disease model data.

## Commands

```bash
nx test model-ad-<lib-name>   # run unit tests for a lib
nx lint model-ad-<lib-name>   # lint a lib
```

For serving the Model-AD app, see the "Serving an App" section in the root `CLAUDE.md` -- the full stack must be running first.

## Storybook

For components that don't call our own backend APIs: add a `.stories.ts` file for new components; for changes to existing components, adjust the existing story if the new behavior fits naturally, or add a new story variant for sufficiently distinct behavior.

Run the model-ad Storybook:

```bash
nx run model-ad-storybook:start
```

## Testing Conventions

Mock data and test fixtures come from `@sagebionetworks/model-ad/testing`.

## Library Map

| Nx Project                                         | Path                                       | Purpose                                                                                                                                |
| -------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `model-ad-api-description`                         | `api-description/`                         | OpenAPI specs (source of truth for the API)                                                                                            |
| `model-ad-api-client-angular`                      | `api-client-angular/`                      | **Generated** Angular HTTP client — do not hand-edit; imported as `@sagebionetworks/model-ad/api-client`                               |
| `model-ad-config`                                  | `config/`                                  | Route paths, colors, help URLs, boxplot styles, tutorial content                                                                       |
| `model-ad-ui`                                      | `ui/`                                      | Shared presentational components (BoxplotComponent, BoxplotsGridComponent, IndividualExpressionDetailsComponent, SearchInputComponent) |
| `model-ad-util`                                    | `util/`                                    | Header and footer navigation links, model organism helpers                                                                             |
| `model-ad-home`                                    | `home/`                                    | Landing page with stats and search                                                                                                     |
| `model-ad-gene-details`                            | `gene-details/`                            | Gene details page with boxplots and RNA data                                                                                           |
| `model-ad-protein-details`                         | `protein-details/`                         | Protein details page with individual proteomics expression                                                                             |
| `model-ad-model-details`                           | `model-details/`                           | Model details page with omics, biomarkers, pathology panels                                                                            |
| `model-ad-differential-expression-comparison-tool` | `differential-expression-comparison-tool/` | Differential expression heatmap comparison tool                                                                                        |
| `model-ad-disease-correlation-comparison-tool`     | `disease-correlation-comparison-tool/`     | Disease correlation heatmap comparison tool                                                                                            |
| `model-ad-marmoset-model-overview-comparison-tool` | `marmoset-model-overview-comparison-tool/` | Marmoset model overview comparison tool                                                                                                |
| `model-ad-mouse-model-overview-comparison-tool`    | `mouse-model-overview-comparison-tool/`    | Mouse model overview comparison tool                                                                                                   |
| `model-ad-services`                                | `services/`                                | Route guards (`guards/`), including legacy URL redirects; route-driven loader for the gene and protein details pages                   |
| `model-ad-styles`                                  | `styles/`                                  | Shared SCSS variables and mixins                                                                                                       |
| `model-ad-testing`                                 | `testing/`                                 | Mock data and test fixtures                                                                                                            |
| `model-ad-themes`                                  | `themes/`                                  | PrimeNG preset (`ModelAdPreset`) consumed by the app and Storybook                                                                     |
| `model-ad-storybook`                               | `storybook/`                               | Storybook host (port 4404) -- picks up all `*.stories.ts` under `libs/model-ad/`                                                       |

## Dependency Layers

Libraries depend only downward:

```
Feature/route components (home, gene-details, model-details, *-comparison-tool)
         ↓
      ui / services
         ↓
        util
         ↓
        config
         ↓
  api-client-angular  (generated from api-description)
         ↓
  testing / styles  (infrastructure)
```

All imports use `@sagebionetworks/model-ad/<lib-name>` path aliases. Feature components also import heavily from `@sagebionetworks/explorers/*` for shared comparison tool infrastructure.

## OpenAPI Workflow

API contracts live in `api-description/`. The Angular HTTP client in `api-client-angular/` is fully generated -- never edit it directly.

After modifying any OpenAPI schema, always regenerate **all** generated clients -- not just `model-ad-api-description`. The `generate` target on client projects depends on `model-ad-api-description:build` automatically, so a single command handles the full chain:

```bash
# After any OpenAPI schema change, regenerate everything
nx run-many -t=generate -p=model-ad-*

# Bundle the OpenAPI specs only (rarely needed standalone)
nx build model-ad-api-description
```

`redocly.yaml` defines two APIs, both built from `src/api.openapi.yaml`: `model-ad-public` (the published bundle in `openapi/openapi.yaml`, used by the Angular client and the API docs) strips nodes flagged `x-sage-internal: true`, and `api-service` (`openapi/api-service.openapi.yaml`, used by the Java server) keeps everything.

## Comparison Tool Pattern

The `*-comparison-tool` libraries all follow the same pattern: they wrap `ComparisonToolComponent` from `@sagebionetworks/explorers/comparison-tool` and provide it with a `ComparisonToolConfig` and `ComparisonToolViewConfig`. Each has its own service that fetches data via the generated API client and transforms it into the config the explorers component expects.
