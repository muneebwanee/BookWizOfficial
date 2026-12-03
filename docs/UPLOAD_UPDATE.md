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
