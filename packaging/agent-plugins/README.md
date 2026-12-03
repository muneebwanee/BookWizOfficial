# Agent manifest templates

These visible JSON templates restore missing native manifests during BookWiz release preparation. Their `0.0.0` version is a placeholder: `tools/sync-agent-manifests.py` fills the current application version when creating an output, then shared release preparation updates all actual manifests together.

Install or publish the generated `.claude-plugin`, `.codex-plugin` and `.antigravity-plugin` files or the packaged agent bundle. Existing valid output manifests are preserved, including custom fields; version consistency remains the release checker's responsibility. These templates do not install dependencies, grant host trust or contain credentials.
