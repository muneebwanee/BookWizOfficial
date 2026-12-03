"""Exercise restoration after browser uploads omit hidden folders (BWNCL-1.0)."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('agent_manifests', ROOT / 'tools/sync-agent-manifests.py')
manifests = importlib.util.module_from_spec(spec)
spec.loader.exec_module(manifests)


class AgentManifests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='bookwiz-manifests-')
        self.addCleanup(self.temporary.cleanup)
        self.folder = Path(self.temporary.name)
        self.root = self.folder / 'source'
        self.root.mkdir()
        (self.root / 'package.json').write_text(json.dumps({'version': '2.3.4'}))
        shutil.copytree(ROOT / manifests.TEMPLATE_DIRECTORY, self.root / manifests.TEMPLATE_DIRECTORY)

    def files(self):
        return {path.relative_to(self.root).as_posix(): path.read_bytes()
                for path in self.root.rglob('*') if path.is_file()}

    def test_visible_source_restores_exactly_four_hidden_manifests_at_current_version(self):
        before = self.files()
        created = manifests.ensure(self.root)
        self.assertEqual(created, list(manifests.TARGETS))
        self.assertEqual(set(self.files()) - set(before), set(manifests.TARGETS))
        for target, template in manifests.TARGETS.items():
            expected = json.loads((self.root / manifests.TEMPLATE_DIRECTORY / template).read_text())
            if target.endswith('/marketplace.json'):
                expected['plugins'][0]['version'] = '2.3.4'
            else:
                expected['version'] = '2.3.4'
            self.assertEqual((self.root / target).read_text(), json.dumps(expected, indent=2) + '\n')
        self.assertEqual(json.loads((self.root / '.codex-plugin/plugin.json').read_text())['skills'], './skills/')
        self.assertEqual(json.loads((self.root / '.antigravity-plugin/plugin.json').read_text())['displayName'], 'BookWiz')
        self.assertFalse((self.root / '.github').exists())

    def test_check_is_read_only_then_generation_is_idempotent(self):
        before = self.files()
        result = subprocess.run([sys.executable, str(ROOT / 'tools/sync-agent-manifests.py'), '--root', str(self.root), '--check'], capture_output=True, text=True)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('Missing:', result.stdout)
        self.assertEqual(before, self.files())
        self.assertFalse((self.root / '.claude-plugin').exists())
        manifests.ensure(self.root)
        after = self.files()
        self.assertEqual(manifests.ensure(self.root), [])
        self.assertEqual(manifests.ensure(self.root, check=True), [])
        self.assertEqual(after, self.files())

    def test_existing_valid_custom_fields_formatting_and_versions_are_preserved(self):
        target = self.root / '.codex-plugin/plugin.json'
        target.parent.mkdir()
        custom = '{"name":"bookwiz", "version":"0.9.0", "skills":"./custom-skills/", "custom":{"enabled":true}}\n'
        target.write_text(custom)
        created = manifests.ensure(self.root)
        self.assertNotIn('.codex-plugin/plugin.json', created)
        self.assertEqual(target.read_text(), custom)
        self.assertEqual(manifests.ensure(self.root, check=True), [])

    def test_missing_template_rejects_partial_configuration_without_writes(self):
        (self.root / manifests.TEMPLATE_DIRECTORY / 'antigravity-plugin.json').unlink()
        before = self.files()
        with self.assertRaisesRegex(ValueError, 'Missing canonical'):
            manifests.ensure(self.root)
        self.assertEqual(before, self.files())

    def test_malformed_template_or_existing_manifest_is_rejected_before_outputs(self):
        for location in ['packaging/agent-plugins/antigravity-plugin.json', '.antigravity-plugin/plugin.json']:
            for contents in ['{', '[]', '{"name":"another-plugin","version":"1.0.0"}', '{"name":"bookwiz","version":"../outside"}']:
                with self.subTest(location=location, contents=contents):
                    path = self.root / location
                    original = path.read_bytes() if path.exists() else None
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text(contents)
                    before = self.files()
                    with self.assertRaises(ValueError):
                        manifests.ensure(self.root)
                    self.assertEqual(before, self.files())
                    self.assertFalse((self.root / '.claude-plugin/plugin.json').exists())
                    if original is None:
                        path.unlink()
                    else:
                        path.write_bytes(original)

    def test_symlink_inputs_and_destinations_cannot_read_or_write_outside_root(self):
        outside = self.folder / 'outside'
        outside.mkdir()
        sentinel = outside / 'plugin.json'
        sentinel.write_text('{"name":"bookwiz","version":"2.3.4"}\n')
        cases = [
            ('packaging/agent-plugins/antigravity-plugin.json', sentinel),
            ('.antigravity-plugin', outside),
            ('.antigravity-plugin/plugin.json', sentinel),
            ('package.json', sentinel),
        ]
        for relative, destination in cases:
            with self.subTest(path=relative):
                path = self.root / relative
                original = path.read_bytes() if path.is_file() else None
                path.parent.mkdir(parents=True, exist_ok=True)
                path.unlink(missing_ok=True)
                path.symlink_to(destination, target_is_directory=destination.is_dir())
                before = sentinel.read_bytes()
                with self.assertRaisesRegex(ValueError, 'symbolic links'):
                    manifests.ensure(self.root)
                self.assertEqual(before, sentinel.read_bytes())
                self.assertEqual(set(p.name for p in outside.iterdir()), {'plugin.json'})
                self.assertFalse((self.root / '.claude-plugin/plugin.json').exists())
                path.unlink()
                if original is not None:
                    path.write_bytes(original)

    def test_unknown_template_names_cannot_expand_the_fixed_output_scope(self):
        extra = self.root / manifests.TEMPLATE_DIRECTORY / 'workflow.json'
        extra.write_text(json.dumps({'target': '../../outside.json', 'name': 'bookwiz', 'version': '2.3.4'}))
        before = self.files()
        manifests.ensure(self.root)
        self.assertEqual(set(self.files()) - set(before), set(manifests.TARGETS))
        self.assertFalse((self.folder / 'outside.json').exists())

    def test_generic_source_fixtures_without_templates_are_unchanged(self):
        shutil.rmtree(self.root / manifests.TEMPLATE_DIRECTORY)
        before = self.files()
        self.assertEqual(manifests.ensure(self.root), [])
        self.assertEqual(manifests.ensure(self.root, check=True), [])
        self.assertEqual(before, self.files())


if __name__ == '__main__':
    unittest.main()
