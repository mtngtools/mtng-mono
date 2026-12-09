# Package Directory

Dependency management is hard. In order for each reference solution to minimize dependencies, components are broken down into smaller, more manageable pieces.

Ultimately the packages will be groups into multiple monorepos, but initially a single monorepo will be used for most packages.

## UTILS

Domain-agnostic technical libraries and helpers. External dependencies limited to types and interfaces.

| Package | Description | Repo | Status |
| :--- | :--- | :--- | :--- |
| `utils-core` | Core utility functions shared across packages. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | alpha |
| `utils-hls-types`¹ | Core types and interfaces for HLS utilities. | [hls](https://github.com/mtngtools/hls) | alpha |
| `utils-hls-parser`¹ | HLS manifest parser for main and variant manifests. | [hls](https://github.com/mtngtools/hls) | alpha |
| `utils-hls-core`¹ | HLS pipeline orchestration and interfaces. | [hls](https://github.com/mtngtools/hls) | alpha |
| `utils-unstorage` | Storage drivers and utilities based on unstorage. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |
| `utils-date` | Dependency-free utilities for date manipulation. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |

## CORE

Pure business logic, types, and interfaces specific to the mtngTOOLS domain. Can depend on: `UTILS`.

| Package | Description | Repo | Status |
| :--- | :--- | :--- | :--- |
| `core` | Main core library. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | alpha |
| `core-admin` | Core types, constants and functions shared across admin mtngTOOLS packages. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | alpha |
| `core-plus` | Extended core functionality. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |

## FRAME

Framework-specific libraries. Can depend on: `UTILS` and `CORE`.

| Package | Description | Repo | Status |
| :--- | :--- | :--- | :--- |
| `frame-vue` | Vue.js component and composable library. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | alpha |
| `frame-vue-mux` | Mux Vue.js component and composable library. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |
| `frame-vue-admin` | Vue.js admin component and composable library. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |
| `frame-h3` | h3 event handler library. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |
| `frame-h3-admin` | h3 admin event handler library. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |
| `frame-nuxt` | Nuxt.js module and layer library. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | alpha |
| `frame-nuxt-admin` | Nuxt.js admin module and layer library. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |
| `frame-date` | Advanced date utilities wrapping date library (Luxon). | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |
| `frame-hls-base`¹ | Default HLS client implementation (Core + Transfer). | [hls](https://github.com/mtngtools/hls) | alpha |
| `frame-hls-cli`¹ | Basic CLI for HLS transfer (no custom transfer options). | [hls](https://github.com/mtngtools/hls) | alpha |
| `frame-hls-transfer`¹ | HLS transfer implementations (fetch, storage). | [hls](https://github.com/mtngtools/hls) | alpha |

## PROVIDE

Utilities and implementations of core interfaces for specific deployment providers. Can depend on: `UTILS` and `CORE`.

| Package | Description | Repo | Status |
| :--- | :--- | :--- | :--- |
| `provide-aws` | AWS implementation of core interfaces. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | alpha |
| `provide-aws-unstorage` | AWS specific storage drivers. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |
| `provide-hls-aws`¹ | AWS S3 implementation of HLS Storage. | [hls](https://github.com/mtngtools/hls) | alpha |
| `provide-mux` | Mux video platform integration. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | planned |

## COMPOSE

Working reference solutions and concrete implementations. Can depend on: `UTILS`, `CORE`, `FRAME`, and `PROVIDE`.

| Repository | Description | Repo | Status |
| :--- | :--- | :--- | :--- |
| `compose-ref-attend-aws-nuxt-mux` | Reference attendee site for AWS + Nuxt + Mux. | [compose-ref-attend-aws-nuxt-mux](https://github.com/mtngtools/compose-ref-attend-aws-nuxt-mux) | alpha |
| `compose-ref-admin-aws-nuxt-mux` | Reference admin site for AWS + Nuxt + Mux. | [compose-ref-admin-aws-nuxt-mux](https://github.com/mtngtools/compose-ref-admin-aws-nuxt-mux) | planned |
| `compose-ref-api-aws-nuxt-mux` | Reference integration for AWS + Nuxt (Nitro) + Mux. | [compose-ref-api-aws-nuxt-mux](https://github.com/mtngtools/compose-ref-api-aws-nuxt-mux) | planned |
| `compose-hls`¹ | Composed HLS core orchestrator with AWS S3 support. | [hls](https://github.com/mtngtools/hls) | alpha |
| `compose-hls-cli`¹ | CLI extending frame-hls-cli with AWS S3 support. | [hls](https://github.com/mtngtools/hls) | alpha |

## DEVELOP

Additional sites and libraries to assist in the development process, such as sandbox sites to show use of library items in a working site.

| Package | Description | Repo | Status |
| :--- | :--- | :--- | :--- |
| `develop-attend-nuxt` | Development attendee site for Nuxt. | [mtng-mono](https://github.com/mtngtools/mtng-mono) | alpha |
| `develop-mock-data` | Recipe-driven deterministic mock meeting data (rooms, sessions, presentations, speakers) for tests and demos without production data. See [package README](packages/develop-mock-data/README.md). | [mtng-mono](https://github.com/mtngtools/mtng-mono) | alpha |

## DEPLOY

Libraries and tooling for **shipping** and **operating** deployed solutions (release automation, deployment packaging, CI helpers, infrastructure-as-code). Distinct from **PROVIDE** (runtime bindings to external services) and **BUILD** (workspace shell). Can depend on: `UTILS`, `CORE`, `FRAME`, `PROVIDE`, and `COMPOSE`.

**Layout in mtng-mono:** **`deploy-*`** libraries under **`packages/`**; **`deploy-recipe-*`** under **`deploy/recipes/`**; **`deploy-suite-*`** under **`deploy/suites/`**.

Naming (details and examples: [spec/deploy/naming-and-orchestration.md](spec/deploy/naming-and-orchestration.md)):

*   **`deploy-*`**: Reusable deployment **libraries** (constructs, shared stacks, helpers).
*   **`deploy-recipe-*`**: **Deployment recipes**—one deployable slice (shared infra, or one app surface). Name by **pattern** + **ref** + optional **slice** (e.g. `deploy-recipe-aws-nuxt-ref-1a-attend`). Shared-only recipes may use a different pattern prefix when they serve **multiple app types** (not only Nuxt).
*   **`deploy-suite-*`**: **Deployment suites**—orchestrate several `deploy-recipe-*` packages via workspace deps and pnpm scripts; not a slice.

### `deploy-*` (libraries)

| Package | Description | Repo | Status |
| :--- | :--- | :--- | :--- |

### `deploy-recipe-*` (recipes)

| Package | Description | Repo | Status |
| :--- | :--- | :--- | :--- |
| `deploy-recipe-mock-data-1` | Publish mock meeting JSON from `develop-mock-data` named recipes to S3 (`MOCK_DATA_S3_BUCKET_NAME`, `MOCK_DATA_S3_BUCKET_KEY_PREFIX`). [README](deploy/recipes/deploy-recipe-mock-data-1/README.md). | [mtng-mono](https://github.com/mtngtools/mtng-mono) | alpha |

### `deploy-suite-*` (suites)

| Package | Description | Repo | Status |
| :--- | :--- | :--- | :--- |

## BUILD (future)

Infrastructure shell. Once packages are split from the initial mono-repo, build repositories will provide the pnpm workspace and turbo build configuration. 

| Repository | Description | Repo | Status |
| :--- | :--- | :--- | :--- |
| `build` | Gitmodules, pnpm workspace, turbo build config. | [build](https://github.com/mtngtools/build) | planned |

## PRODUCE (.NET)[^2]

The **Produce** domain's .NET surface (desktop apps, the local controller and its manager services, and their shared libraries). Each row below **is** the whole overview — 1-liner + repo link + status; the canonical spec is co-located with the code in **mtng-dotnet-mono** and never duplicated here ([ADR-0006](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/spec/adr/0006-spec-placement-and-docs.md)). Naming follows `MtngTools.<Layer>.<Area>…` ([ADR-0003](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/spec/adr/0003-package-and-namespace-naming.md)); see the [landing note](spec/produce/README.md).

| Package | Description | Repo | Status |
| :--- | :--- | :--- | :--- |
| `MtngTools.App.MTPresentConsole.Avalonia` | MTPresentConsole as mtng ships it: a control-only deployable whose `Main` is one call into the UI runner and whose `appsettings.json` sets no key, opening one window with the room's run of show, program and preview, and Send, which puts the room into a phase with `presentation.enter`; published per flavour, `net10.0` and `net10.0-windows` ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/AppCore/MtngTools.AppCore.MTPresent/apps/MtngTools.App.MTPresentConsole.Avalonia/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.AppCore.Backdrop` | The backdrop family's deliberately thin AppCore — backdrop-only logic, today the hide-cap state machine: receiver-side clamp to the local cap, a deadline that only ever moves earlier, session-scoped so restarting always paints ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/AppCore/MtngTools.AppCore.Backdrop/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.AppCore.MTPresent` | The MTPresent family's framework-agnostic heart, as its first slice MTPresentConsole needs it: `PresentClientDirector`, which answers the Present component's port over the backbone and sends `presentation.enter` in `SelfContained` mode; the run-of-show file's setting, `MTPresentConsole:RunOfShow:File`, and the internal loader that reads the file once; and the control window's view model ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/AppCore/MtngTools.AppCore.MTPresent/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.AppCore.MTPresent.Avalonia` | The MTPresent family's Avalonia head: `PresentControlWindow`, the Present component over a status bar in its own Fluent dark theme, opened through the family's factory pair, and the family's line `AddMTPresent()` with its doors ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/AppCore/MtngTools.AppCore.MTPresent.Avalonia/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.AppCore.MTWindows` | The MTWindows family's framework-agnostic heart: the slot engine (three-row reconcile, create-then-swap, unmount under a timeout) and the walking-skeleton host — `ScreenApp` with its fatal startup self-check, per-window `WindowHost` binding `window.set-slot-content` and `window.close` over the backbone ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/AppCore/MtngTools.AppCore.MTWindows/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.Compose.MTWindows` | The batteries-included screen app: the MTWindows family committed to `Provide.Backbone.RabbitMq`, connected under the family participant name `<machine>-mtwindows` — an awaited compose door that opens the connection (waiting out an unreachable broker, throwing on missing credentials) and builds `ScreenApp` over it; the family assembly never references the adapter, so a zero-RabbitMQ build stays a composition choice ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/AppCore/MtngTools.AppCore.MTWindows/composes/MtngTools.Compose.MTWindows/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.Core.Backbone` | The backbone port every Manager and Client depends on instead of a broker; derives its own exchange and routing key from the message ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/Core/MtngTools.Core.Backbone/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.Core.Configuration` | Configurable concepts as hand-written getter interfaces — ports — with a shipped default implementation of each, and the departure report naming who answers them ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/Core/MtngTools.Core.Configuration/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.Core.Configuration.DependencyInjection` | Registers every configuration port's default in one call and replaces named ones explicitly, refusing a port it never registered, a second claim on one, and any port already answered by something other than its mtngTOOLS default ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/Core/MtngTools.Core.Configuration.DependencyInjection/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.Core.Folders` | Stage 0: resolves and seeds the closed set of `MT*` folder variables into the process environment before configuration or DI exist, so a config string can compose against `%MTApplicationLogFolder%` on every OS ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/Core/MtngTools.Core.Folders/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.Core.MeetingData.Configuration` | What meeting data needs because of configuration: the phase library port at `MeetingData:Phases:Library`, the reduction settings under `MeetingData:Phases:`, and the factory a host reduces presets through, with room and session scopes ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/Core/MtngTools.Core.MeetingData.Configuration/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.Core.MeetingData.Configuration.DependencyInjection` | Registers the phase library port, the reduction settings and the phase reducer factory in one call, each `TryAdd`ed, with a door per port that replaces its default once ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/Core/MtngTools.Core.MeetingData.Configuration.DependencyInjection/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.Core.UI` | The shared framework-agnostic UI assembly: the DisplaySelection plan vocabulary — a plan for choosing a display, never a display identifier — the continuous display→window reconciler, window-geometry resolution (per-axis offset/size unions, labels and composites, resolved by pure formulas over a supplied reference rectangle with overflow detected, never clamped), and the slot-hosting contracts every component and head shares (the VM-first component registry, the slot context with its scoped broker connection) ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/Core/MtngTools.Core.UI/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.Core.UI.PresentComponent` | The Present component's framework-free shared state, one per console: the run of show's presentation blocks and phase rows, the program and preview panes, the operator's click and Send, and the port `IPresentRoom` its director answers ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/Core/MtngTools.Core.UI.PresentComponent/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |
| `MtngTools.Core.Wire` | Mechanical C# mirror of the TS/Zod wire contract, generated from `mtng-wire-schemas`; carries the timer and backdrop message sets and the window slot-content trio ([spec](https://github.com/mtngtools/mtng-dotnet-mono/blob/main/src/spec/Core/MtngTools.Core.Wire/README.md)). | [mtng-dotnet-mono](https://github.com/mtngtools/mtng-dotnet-mono) | alpha |

[^1]: These packages live in the **hls** repository, not the main monorepo.

[^2]: The PRODUCE (.NET) surface lives in the **mtng-dotnet-mono** repository, not the main monorepo; that repo's `spec/` is the source of truth (ADR-0006).
