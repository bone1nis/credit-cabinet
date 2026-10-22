"""Regression checks for source exports and private/runtime exclusions (stdlib only)."""
from pathlib import Path
import tempfile
import unittest
import zipfile

from package_release import create_release, REQUIRED, verify_release


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'source'
        self.output = Path(self.temp.name) / 'release.zip'
        for name in REQUIRED:
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('synthetic source')

    def test_keeps_ef_sources_and_examples_but_excludes_secrets_and_runtime(self):
        for name in ['.env.vps', 'frontend/.env.local', 'deploy/private.key',
                     'backend/data/test.db', 'backend/src/CreditCabinet.Api/Data/files/file.pdf',
                     'frontend/node_modules/a/index.js', 'backend/bin/app.dll',
                     'docs/ml-schemas/__pycache__/test.pyc', '.git/config',
                     'ml/cashflow/ml_service/__pycache__/engine.pyc', 'ml/cashflow/.venv/config',
                     'ml/assistant/local-model.gguf', 'ml/assistant/model.safetensors', 'ml/assistant/.env',
                     'docs/ml-schemas/check_contract.py', 'docs/ml-schemas/fixture_server.py',
                     'CONTEXT.md', 'docs/improvement-plan.md', 'docs/improvement-progress.md',
                     'docs/ml-tasks.md', 'docs/ml-summary.md', 'docs/screenshots/finance-review.png',
                     'product-brief.pdf']:
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('DO NOT SHIP')
        example = self.root / 'frontend/.env.example'
        example.write_text('VITE_API_MODE=http')
        executable = self.root / 'backend/dotnet.sh'
        executable.write_text('#!/bin/sh\nexit 0\n')
        executable.chmod(0o755)
        create_release(self.root, self.output)
        with zipfile.ZipFile(self.output) as bundle:
            self.assertIn('backend/src/CreditCabinet.Api/Data/AppDbContext.cs', bundle.namelist())
            self.assertIn('frontend/.env.example', bundle.namelist())
            self.assertIn('ml/cashflow/Dockerfile', bundle.namelist())
            self.assertIn('ml/cashflow/ml_service/engine.py', bundle.namelist())
            self.assertIn('ml/assistant/assistant_service/server.py', bundle.namelist())
            self.assertTrue((bundle.getinfo('backend/dotnet.sh').external_attr >> 16) & 0o111)
            self.assertFalse(any(b'DO NOT SHIP' in bundle.read(name) for name in bundle.namelist()))
        self.assertTrue(self.output.with_suffix('.zip.sha256').is_file())
        verify_release(self.output)
        with self.assertRaises(ValueError):
            create_release(self.root, self.output)

    def test_missing_cashflow_source_prevents_an_incomplete_release(self):
        (self.root / 'ml/cashflow/ml_service/engine.py').unlink()
        with self.assertRaisesRegex(ValueError, 'Required source files missing'):
            create_release(self.root, self.output)

    def test_missing_chat_source_prevents_an_incomplete_release(self):
        (self.root / 'ml/assistant/assistant_service/engine.py').unlink()
        with self.assertRaisesRegex(ValueError, 'Required source files missing'):
            create_release(self.root, self.output)

    def test_rejects_symlinks_in_source(self):
        (self.root / 'frontend/external').symlink_to('/etc/hosts')
        with self.assertRaisesRegex(ValueError, 'Symlink'):
            create_release(self.root, self.output)

    def test_rejects_unsafe_archive_and_modified_content(self):
        create_release(self.root, self.output)
        for bad_name in ['../outside', '/absolute', 'frontend/.env.local', 'frontend/duplicate.txt']:
            bad = Path(self.temp.name) / ('bad-' + str(len(bad_name)) + '.zip')
            with zipfile.ZipFile(self.output) as original, zipfile.ZipFile(bad, 'w') as changed:
                for info in original.infolist():
                    content = original.read(info.filename)
                    if info.filename == 'README.md':
                        content = b'modified after packaging'
                    changed.writestr(info, content)
                changed.writestr(bad_name, b'bad')
            with self.assertRaises(ValueError):
                verify_release(bad)
        # With no extra path, changed content must still fail the manifest checksum.
        with zipfile.ZipFile(self.output) as original, zipfile.ZipFile(Path(self.temp.name) / 'changed.zip', 'w') as changed:
            for info in original.infolist():
                changed.writestr(info, b'tampered' if info.filename == 'README.md' else original.read(info.filename))
        with self.assertRaisesRegex(ValueError, 'Checksum'):
            verify_release(Path(self.temp.name) / 'changed.zip')


if __name__ == '__main__':
    unittest.main()
