# Upload a complete BookWiz update

The GitHub browser uploader can omit hidden directories. Copying new tests and application files without the matching workflow files leaves the old release automation active. A version tag alone does not mean a new download has been published.

## Two workflows must be updated at their actual paths

Use the GitHub editor links below and replace the entire file with the matching visible copy from this update:

| Actual GitHub workflow | Content to paste |
| :--- | :--- |
| [Edit Refresh source archives](https://github.com/muneebwanee/BookWizOfficial/edit/master/.github/workflows/sync-source-archives.yml) | [packaging/github/sync-source-archives.yml](../packaging/github/sync-source-archives.yml) |
| [Edit Source checks](https://github.com/muneebwanee/BookWizOfficial/edit/master/.github/workflows/source-checks.yml) | [packaging/github/source-checks.yml](../packaging/github/source-checks.yml) |

Use these links if your uploader does not show `.github`. Putting a workflow only at the repository root or under `packaging/` does not activate it. Keep the actual workflow and its visible copy identical. GitHub's browser code editor can stage these together with the other changes in one commit.

## Apply the source files

Extract the newest update ZIP and replace files at their exact paths, preserving folders. Commit the full update together, including both workflow replacements. Do not upload the ZIP itself as an application source file. Do not reapply an older update afterward: old `package.json`, release-state and native version files can roll back the prepared version and collide with existing immutable tags.

Hidden plugin manifests can now be recovered from visible templates. `python3 tools/sync-agent-manifests.py` restores missing `.claude-plugin`, `.codex-plugin` and `.antigravity-plugin` files. The central release workflow does this automatically before fingerprinting and commits the files at the selected version. It preserves valid existing custom metadata and refuses malformed JSON or symbolic-link paths. `--check` reports missing files without writing.

The small update ZIP omits the eight large generated source ZIPs. **Refresh source archives** regenerates those and their checksums before dispatching builds. No old tags or published downloads need manual deletion.

## Verify completion

After the complete commit, inspect these Actions runs:

1. **Source checks**: application, metadata, agent and source-package tests pass.
2. **Refresh source archives**: commits consistent versions, verifies the committed source and dispatches builds.
3. All eight **BookWiz** edition builds: each creates a verified package.
4. **Publish current downloads**: publishes one combined release only after every edition is ready.

The previous published release remains available until the replacement finishes. A green source check does not mean all native builds have finished. If files were uploaded in separate commits, earlier failed or cancelled runs remain in Actions history; evaluate the runs for the final complete commit and its prepared version tag.

Locally, run `npm run sync:agents`, `npm run check:version`, `npm run check`, `npm test`, `npm run check:agent` and `npm run check:archives` after version/source preparation. If the source changed after preparation, let the central workflow prepare the next version rather than manually editing hashes or tags.

## Book preview and in-app voice update

The preview/voice update ZIP contains only changed and new source files at their repository paths. Include the whole `dist/vendor/phonon-tts/` directory: its worker, JavaScript, WASM and licence files are required together. There are no model weights, API keys, `node_modules` or new hidden workflow replacements in this particular update. No files need deleting. The existing hidden workflows and plugin manifests must remain in the repository.

Upload the extracted files, not the ZIP. GitHub's central **Refresh source archives** workflow prepares the next shared patch version, restores agent manifests, refreshes the eight source ZIPs and dispatches native builds. Do not copy an old prepared version or source ZIP over its generated commit. Android/iOS preview fixes take effect after installing the newly built app; uploading source cannot modify an already installed binary.

For local setup, use `npm ci --ignore-scripts`, `npm run check` and `npm test`. No new npm or Python package is required for in-app speech; the pinned browser runtime is bundled. Run `npm run preview` and visit its `index.html` route for the working app; `preview.html` is the isolated developer tour. Open a book, then **Listen**. Load the local voice once, or connect an OpenAI API key for cloud speech. See [Voice studio](VOICE_STUDIO.md) for exports and limits.

## Voice-worker checksum repair

If Source checks or platform builds stop with `Neural voice vendor file changed: .../workerHelpers.js`, apply the complete checksum-repair update in one commit. Git converted upstream CRLF text to LF; the corrected verifier records both original upstream hashes and canonical text hashes. It still rejects executable changes and requires exact WebAssembly bytes. Do not edit checksums by hand or disable the check. No hidden workflow replacement or manual version edit is required for this repair; the existing central workflow prepares the next version and refreshes source archives.

## Platform test-layout repair

If Source checks pass but platform jobs stop with `ENOENT` in `tests/native-proof-navigation.test.mjs`, upload the platform-test repair together. Platform packages deliberately contain only their selected native host. The test now skips only hosts excluded by a valid source manifest and still fails when a selected host is missing. Packaging regressions exercise all eight real platform selections so full-repository checks cover this build-layout difference too. No workflow replacement, dependency update or file deletion is required; the central workflow prepares the next release version after upload.

## Hosted Apple runners and transient collection failures

The Apple workflow update selects `macos-15-intel` with the documented Xcode 26.2 installation to avoid the macOS ARM runner capacity failure reported by GitHub while retaining modern Apple SDKs. It retains universal Mac output and the existing Apple targets. Replace all four actual `.github/workflows/build-*.yml` files supplied in this update along with their visible `packaging/github/` copies. The collector retries temporary connection failures up to three times without retrying permission failures or forwarding API credentials to artifact storage. Publication still requires all eight successful builds. A green waiting publisher run does not mean a release was published.

## Listening, saved productions and creator update

Upload all files from the latest creator update ZIP together, preserving their repository paths. Include the new job manager and production-library modules, the changed media renderer, application controls, styles, tests and documentation. No new npm or Python package is required for the in-app flow. Keep the existing hidden workflows and plugin files; this feature update does not require replacing them or manually changing version fields. The central release workflow prepares the next shared version and rebuilds source and app packages.

After installing or opening the updated app, use **Listen** for reading, **Create** for narration/video jobs and **Saved** to revisit finished work. Return to writing without stopping the player or production queue. Download important productions: these local media files are separate from ordinary book JSON backups, and operating-system suspension can interrupt unfinished jobs. See [the listening and creation guide](VOICE_STUDIO.md) for setup, combining chapters, exports and storage limits.

### Hidden Apple workflow files in this update

The four actual workflow files must match the visible copies already uploaded to GitHub. If your uploader hides dotfolders, use these editor links and paste the corresponding file from `packaging/github/`:

- [iPhone and iPad workflow](https://github.com/muneebwanee/BookWizOfficial/edit/master/.github/workflows/build-ios.yml): `packaging/github/build-ios.yml`
- [Watch companion workflow](https://github.com/muneebwanee/BookWizOfficial/edit/master/.github/workflows/build-watchos.yml): `packaging/github/build-watchos.yml`
- [Apple TV workflow](https://github.com/muneebwanee/BookWizOfficial/edit/master/.github/workflows/build-tvos.yml): `packaging/github/build-tvos.yml`
- [Mac workflow](https://github.com/muneebwanee/BookWizOfficial/edit/master/.github/workflows/build-macos.yml): `packaging/github/build-macos.yml`

Keep the original file paths. No files need deleting. The central release workflow updates versions, source ZIPs and the agent bundle after the full upload; do not overwrite its prepared metadata with an older ZIP.

## Creation controls and shelf alignment repair

Upload all files from the creation-controls update ZIP together at their existing paths. This repair changes the player, render progress, saved-media storage, styling, tests and guide. No hidden file replacement, dependency installation or file deletion is required. Existing saved productions are retained by an automatic local database migration.

The central **Refresh source archives** workflow prepares the next version and regenerates source archives after upload. Wait for the new app builds and install the new version on native devices. In the web edition, reopen or reload after the new offline cache installs. Test saved audio with a video running: Pause should become Resume, Cancel should stop only the render, and Keep writing should leave playback available in the player bar.
