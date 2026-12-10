# Faster IPS test automation

7 December 2026 · Reviewed workflows at `f127df3`.

**The largest opportunity is macOS runner time.** A commit that changed only `tasks.md` ran a 24m40s Swift CodeQL job. On an app change, the iOS job took 25m40s, with almost 15 minutes between the last test-bundle build output and the first app-launch log. Two smaller opportunities have direct evidence. The same site validation ran twice on one push, and local viewer coverage runs dropped from about 18s to 7s when two workers reused their environment.

## Where the time goes

Times below are job or step durations from GitHub Actions, rounded to seconds. Jobs run concurrently. A minute saved in one job shortens feedback only when that job controls completion.

| Check | Observed time | What consumed it |
| --- | ---: | --- |
| Swift CodeQL on a documentation-only push | 24m40s | 21m15s in the instrumented build, 1m58s in analysis. The other five language jobs also ran. [Run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47789882377) |
| iOS | 25m40s | IPSKit took 46s. The simulator step took 24m18s, including 7m27s for the UI test suite itself. [Run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47779392402) |
| Viewer | 2m15s–2m19s | Coverage took 34–37s, Chromium installation 17–18s, and the browser step 59–60s. [Main run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47779392539) · [PR run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47796054845) |
| Viewer against the real service | 2m11s–2m23s | Cargo built all targets in 65–67s. The subsequent browser step, including startup, took 15s in both runs. [Main run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47779392405) · [PR run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47796054885) |
| Rust service | 2m09s | Clippy took 65s. The nextest step took 31s, of which the runner reported 2.499s executing all 49 tests. The separate MSRV job took 71s concurrently. [Run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47779392335) |
| Android | 2m26s | The combined Gradle test, assemble and lint invocation took 97s. Gradle cache post-processing took 13s. [Run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47789387520) |

## Changes in priority order

### 1. Avoid repeating Swift analysis for unrelated changes

The six-language CodeQL workflow runs on every PR to `main` and every push to it. On the viewer PR sampled here, Swift started about five minutes after workflow creation, then ran for 22m53s. Both viewer checks had finished before Swift started. Whether this delayed merging depends on the repository’s required checks. [CodeQL workflow](../../../.github/workflows/codeql.yml) · [PR analysis](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47796056418)

Start with an explicit allowlist for prose-only diffs such as the root handoff. Keep the workflow reporting its required status and gate the expensive jobs inside it. Treat workflow edits, build inputs, shared tooling, dependency files and unclassified paths as requiring analysis. Exercise additions, deletions and renames. Retain full scheduled and manual analysis, and check branch protection and code-scanning merge rules on a trial PR before rollout. For the sampled handoff, this would have avoided 24m40s of macOS job time alone.

For changes that do require Swift analysis, trial a single simulator architecture on the macOS runner. The instrumented generic-simulator build log shows LilyUI compilation for both `arm64` and `x86_64`. Compare clean builds at the same revision, check for architecture-conditional sources and compare extracted Swift files and analysis results before adopting it. Source extraction must still see compilation. [Swift build job](../../../.github/workflows/codeql.yml) · [Build log](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47789882377)

### 2. Separate simulator startup from iOS test execution

Two runs show the same pattern. On 7 December there was a **14m50s log gap** after the test bundle was signed and touched. On 27 November there was a **7m30s gap** before the first app test suite. The timestamps bound the delay but do not establish how much was simulator boot, test-runner launch or host contention. IPSKit’s 129 tests executed in 1.8s on 7 December. Optimizing those assertions would barely affect this job. [December run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47779392402) · [November run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/46056557264)

Select the intended iPhone simulator by UDID, start booting it while IPSKit builds, and record boot readiness, `build-for-testing`, first app test and `test-without-building` separately. Use the same destination, signing options and derived-data directory for both Xcode commands. Compare several clean-runner pairs and confirm both app test targets still run. This experiment can distinguish an opportunity to overlap startup from a delay that persists after the simulator is ready. [iOS workflow](../../../.github/workflows/ios-check.yml) · [Test scheme](../../../international-patient-summary-app-with-swift/IPSApp.xcodeproj/xcshareddata/xcschemes/IPSApp.xcscheme)

There is also a specific two-minute opportunity inside the suite. On both dates, `testPasteRefusalAndShare` twice spent about 60s waiting for app idleness immediately after tapping Paste, before its helper handled the system permission alert. The helper’s three-second existence timeout was downstream. Trial an interruption handler registered before the tap, or separate permission-prompt coverage from the subsequent import cases on a simulator with the permission already granted. Verify the real permission interaction, invalid refusal, valid import and share sheet still have coverage. [Paste UI test](../../../international-patient-summary-app-with-swift/UITests/IPSAppUITests.swift#L211)

### 3. Build only the service executable for browser integration

Replace the integration job’s prebuild with `cargo build --locked --bin international-patient-summary-service-with-axum`. The harness invokes the same executable for migration, key generation and serving. The dedicated service and MSRV jobs already cover all targets. I verified the binary-only command locally with the lockfile and offline dependencies. Its warm build took 5.50s. The 65–67s CI figures are cold **all-target** builds, so their difference is not a measured saving. Time both commands on comparable clean runners. [Integration workflow](../../../.github/workflows/viewer-service-check.yml) · [Harness](../../../international-patient-summary-ui-with-svelte/playwright.service.config.ts) · [Service checks](../../../.github/workflows/service-check.yml)

Then trial a cache for compiled dependencies and Cargo downloads. Include the actual compiler version, runner OS and architecture, build profile and lockfile in the key. Keep the stable and MSRV artifacts separate. Measure restore and save time as well as compilation. The 2.499s nextest execution leaves little to gain from database-test sharding.

### 4. Run the site gate once per main push

On `1589701`, the standalone Site check took 37s. Publish site called the same reusable check on the same SHA and spent another 33s before publishing. Remove the overlapping standalone `push` trigger, retain its PR, manual and reusable entry points, and keep the publisher dependent on the reusable check. Verify the trigger union for changes to locales, the site, either workflow and `bin/publish`. This saves one runner job per matching push. The two jobs ran concurrently, so the saving is primarily runner time. [Standalone run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47779392629) · [Publish run](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47779392280) · [Trigger and dependency](../../../.github/workflows/publish-site.yml)

### 5. Reduce browser setup and duplicate accessibility scans

Both viewer jobs use default headless Chromium. Their installer downloads full Chrome and the headless shell. The pinned CLI’s dry run confirmed `pnpm exec playwright install --with-deps --only-shell chromium` omits the full Chrome download and retains the shell and FFmpeg. Trial this on a clean Linux runner against both suites. Only part of the 17–26s installation steps is avoidable. [Viewer config](../../../international-patient-summary-ui-with-svelte/playwright.config.ts) · [Integration config](../../../international-patient-summary-ui-with-svelte/playwright.service.config.ts) · [CI download log](https://github.com/international-patient-summary/international-patient-summary/actions/runs/47796054845)

The accessibility suite declares eight route/theme combinations, ten fixture/theme combinations and twenty fixture/locale combinations, for 38 scans. Five English fixture scans overlap if the locale loop uses the default light theme. Make the theme in that loop explicit, then enumerate the unique route/fixture, locale and theme tuples once. Verify that all original combinations occur and still run axe. Keep the render/PDF performance budget separate from any proposed increase in browser workers, since CPU contention changes what it measures. [Accessibility matrix](../../../international-patient-summary-ui-with-svelte/e2e/a11y.spec.ts) · [Fixture and locale defaults](../../../international-patient-summary-ui-with-svelte/e2e/helpers.ts) · [Performance budget](../../../international-patient-summary-ui-with-svelte/e2e/budget.spec.ts)

## Local measurements and rollout

**Viewer coverage.** With two fork workers and identical coverage thresholds, four runs in A–B–B–A order of the installed `vitest run --coverage --maxWorkers=2` took 18.61s and 17.40s with isolation, and 7.21s and 7.05s with `--no-isolate`. A fifth run with reuse and shuffled file order (seed 1207) took 7.00s. All returned the same 504 passes, nine skips, 100% lines and 94.37% branches. These are CLI wall times with warm dependencies and build caches. The repeatable local saving was about 11s per coverage invocation.

Environment reuse shares state across test files. The suite has a viewer singleton, service and tour sessions, browser storage and global mocks. Run several shuffle seeds in CI and check coverage and teardown before adopting reuse. Keep an isolated run available for investigating order-dependent failures. A separate trial with the isolated `vmThreads` pool failed 18 tests across three files, including PDF and loader tests that require `ReadableStream`. The current setup supports a fork-reuse trial. [Vitest configuration](../../../international-patient-summary-ui-with-svelte/vite.config.ts) · [Suite cleanup](../../../international-patient-summary-ui-with-svelte/vitest-setup.ts)

Six sequential, warm, non-coverage Vitest runs on this arm64 Mac used the same 41 files and produced 504 passes and nine skips apiece. Invocation order was default, four forks, four threads, then the reverse. Times include process startup.

| Setting | Two wall-clock samples |
| --- | --- |
| Repository defaults | 7.94s, 7.85s |
| Four fork workers | 12.74s, 8.81s |
| Four thread workers | 8.63s, 7.04s |

These results give little reason to impose a global worker count. For local reader edits, the narrower command `pnpm exec vitest run src/lib/fhir/{bundle,absent,sections}.test.ts` exercised 26 tests in three files. Both Node and jsdom passed them, but their measured ranges overlapped. Keep the full suite and coverage gate in CI. Android already enables Gradle’s configuration and build caches, and runs all three verification tasks in one invocation. Collect a task-level profile before changing its worker count or splitting it across runners. [Viewer configuration](../../../international-patient-summary-ui-with-svelte/vite.config.ts) · [Android cache configuration](../../../international-patient-summary-app-with-kotlin/gradle.properties) · [Android workflow](../../../.github/workflows/android-check.yml)

For each trial, record time to the last required check, summed runner-minutes by OS, test counts/skips and failures. Compare warm and cold runs separately. Land the duplicate site gate and headless installation independently so their savings are attributable. The baseline comes from completed CI jobs and local experiments. The proposed workflow changes have not been deployed.
