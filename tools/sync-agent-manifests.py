#!/usr/bin/env python3
"""Restore missing agent manifests from visible templates (BWNCL-1.0).

Existing valid manifests are preserved, including custom fields and formatting.
Shared release preparation owns their version updates. This tool performs no Git
operations and never writes workflow files.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE_DIRECTORY = 'packaging/agent-plugins'
TARGETS = {
    '.claude-plugin/plugin.json': 'claude-plugin.json',
    '.claude-plugin/marketplace.json': 'claude-marketplace.json',
    '.codex-plugin/plugin.json': 'codex-plugin.json',
    '.antigravity-plugin/plugin.json': 'antigravity-plugin.json',
}


def checked_path(root: Path, relative: str) -> Path:
    """Reject symlinks and non-directory parents before reads or writes."""
    path = root
    parts = Path(relative).parts
    for index, part in enumerate(parts):
        path = path / part
        if path.is_symlink():
            raise ValueError('Agent manifest paths cannot contain symbolic links: ' + relative)
        if path.exists() and index < len(parts) - 1 and not path.is_dir():
            raise ValueError('Agent manifest parent is not a directory: ' + relative)
    if path.exists() and not path.is_file():
        raise ValueError('Agent manifest is not a regular file: ' + relative)
    return path


def read_json(path: Path, label: str) -> dict:
    try:
        value = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise ValueError('Cannot read agent manifest JSON: ' + label) from error
    if not isinstance(value, dict):
        raise ValueError('Agent manifest must be a JSON object: ' + label)
    return value


def valid_version(value, label: str) -> str:
    if not isinstance(value, str) or not re.fullmatch(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)', value):
        raise ValueError('Agent manifest needs a stable major.minor.patch version: ' + label)
    return value


def validate(value: dict, target: str) -> None:
    if target.endswith('/marketplace.json'):
        plugins = value.get('plugins')
        if not isinstance(plugins, list) or not all(isinstance(plugin, dict) for plugin in plugins):
            raise ValueError('Agent marketplace needs a plugins list: ' + target)
        matches = [plugin for plugin in plugins if plugin.get('name') == 'bookwiz']
        if len(matches) != 1:
            raise ValueError('Agent marketplace needs exactly one BookWiz entry: ' + target)
        valid_version(matches[0].get('version'), target)
    else:
        if value.get('name') != 'bookwiz':
            raise ValueError('Agent manifest name must be bookwiz: ' + target)
        valid_version(value.get('version'), target)


def ensure(root=ROOT, *, check: bool = False) -> list[str]:
    """Create missing manifests; return missing paths without writing in check mode.

    Source fixtures and older checkouts without any visible templates are left
    alone. A partial template set is an error. Every input and destination is
    validated before the first output is created.
    """
    root = Path(root)
    if root.is_symlink() or not root.is_dir():
        raise ValueError('Agent manifest root must be a regular directory.')
    root = root.resolve()
    templates = {
        target: checked_path(root, TEMPLATE_DIRECTORY + '/' + name)
        for target, name in TARGETS.items()
    }
    if not any(path.exists() for path in templates.values()):
        return []
    missing_templates = [path.name for path in templates.values() if not path.is_file()]
    if missing_templates:
        raise ValueError('Missing canonical agent manifest templates: ' + ', '.join(missing_templates))
    package = read_json(checked_path(root, 'package.json'), 'package.json')
    version = valid_version(package.get('version'), 'package.json')
    pending = {}
    for target, template in templates.items():
        value = read_json(template, TEMPLATE_DIRECTORY + '/' + template.name)
        validate(value, target)
        path = checked_path(root, target)
        if path.exists():
            validate(read_json(path, target), target)
            continue
        if target.endswith('/marketplace.json'):
            for plugin in value['plugins']:
                if plugin.get('name') == 'bookwiz':
                    plugin['version'] = version
        else:
            value['version'] = version
        pending[target] = json.dumps(value, indent=2) + '\n'
    if not check:
        for target, contents in pending.items():
            path = checked_path(root, target)
            path.parent.mkdir(parents=True, exist_ok=True)
            path = checked_path(root, target)
            # Exclusive creation protects any manifest created after validation.
            with path.open('x', encoding='utf-8', newline='\n') as stream:
                stream.write(contents)
            path.chmod(0o644)
    return list(pending)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=ROOT)
    parser.add_argument('--check', action='store_true', help='Report missing manifests without writing.')
    args = parser.parse_args(argv)
    try:
        missing = ensure(args.root, check=args.check)
    except (ValueError, OSError) as error:
        parser.exit(1, str(error) + '\n')
    if missing:
        print(('Missing: ' if args.check else 'Created: ') + ', '.join(missing))
    else:
        print('Agent plugin manifests are present; existing valid metadata was preserved.')
    return int(args.check and bool(missing))


if __name__ == '__main__':
    raise SystemExit(main())
