#!/usr/bin/env python3
"""Package a source snapshot without Git, dependencies, runtime data or env secrets."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import zipfile

ROOTS = ('frontend', 'backend', 'ml', 'docs', 'deploy', '.github')
TOP_FILES = ('README.md', 'AGENTS.md', 'THIRD_PARTY_NOTICES.md',
             '.env.example', '.nvmrc', '.gitignore', 'docker-compose.yml')
EXCLUDED_DIRS = {'.git', '.ssh', '.agents', '.codex', '.idea', '.vs', '__pycache__',
                 'backups', 'node_modules', 'bin', 'obj', 'dist', 'test-results', 'playwright-report',
                 '.pnpm-store', '.venv', 'venv', 'release'}
RUNTIME_PREFIXES = ('backend/data', 'backend/src/CreditCabinet.Api/Data/files')
REQUIRED = {'frontend/package.json', 'frontend/pnpm-lock.yaml', 'frontend/Dockerfile',
            'backend/CreditCabinet.slnx', 'backend/Dockerfile',
            'backend/src/CreditCabinet.Api/Data/AppDbContext.cs',
            'backend/src/CreditCabinet.Api/Data/JsonColumns.cs',
            'deploy/compose.vps.yml', 'docker-compose.yml', 'README.md',
            'ml/cashflow/Dockerfile', 'ml/cashflow/ml_service/engine.py',
            'ml/cashflow/ml_service/server.py', 'ml/cashflow/docs/openapi.json',
            'ml/assistant/Dockerfile', 'ml/assistant/assistant_service/server.py',
            'ml/assistant/assistant_service/engine.py', 'ml/assistant/docs/openapi.json'}
MANIFEST = 'RELEASE-MANIFEST.json'


def excluded(name):
    path = PurePosixPath(name)
    if name in {'docs/ml-schemas/check_contract.py', 'docs/ml-schemas/fixture_server.py'}:
        return True
    if name == 'CONTEXT.md' or name == 'docs/screenshots' or name.startswith('docs/screenshots/'):
        return True
    if name.startswith('docs/') and path.suffix == '.md' and name not in {
            'docs/architecture.md', 'docs/ml-contract.md', 'docs/user-journey.md'}:
        return True
    if any(part in EXCLUDED_DIRS for part in path.parts):
        return True
    if any(name == prefix or name.startswith(prefix + '/') for prefix in RUNTIME_PREFIXES):
        return True
    base = path.name.lower()
    if base.startswith('.env') and base != '.env.example':
        return True
    return (base in {'.ds_store', 'credentials.json'} or base.startswith('service-account')
            or base.endswith(('.pem', '.key', '.p12', '.pfx', '.db', '.sqlite', '.sqlite3',
                              '.db-wal', '.db-shm', '.sqlite-wal', '.sqlite-shm', '.pyc', '.log', '.zip', '.sha256', '.tar.gz',
                              '.gguf', '.safetensors', '.onnx', '.pt', '.bin')))


def source_files(root):
    def walk(path):
        name = path.relative_to(root).as_posix()
        if excluded(name):
            return
        if path.is_symlink():
            raise ValueError('Symlink outside package rules: ' + name)
        if path.is_dir():
            for child in sorted(path.iterdir()):
                yield from walk(child)
        elif path.is_file():
            yield path
    for name in TOP_FILES:
        if (root / name).exists():
            yield from walk(root / name)
    for name in ROOTS:
        if (root / name).exists():
            yield from walk(root / name)


def verify_release(archive):
    with zipfile.ZipFile(archive) as bundle:
        names = bundle.namelist()
        if len(names) != len(set(names)):
            raise ValueError('Duplicate archive entries')
        for info in bundle.infolist():
            name = info.filename
            path = PurePosixPath(name)
            if path.is_absolute() or '..' in path.parts or '\\' in name or path.as_posix() != name:
                raise ValueError('Unsafe archive path: ' + name)
            if stat.S_ISLNK(info.external_attr >> 16) or excluded(name):
                raise ValueError('Forbidden archive entry: ' + name)
        manifest = json.loads(bundle.read(MANIFEST))
        files = manifest['files']
        if not isinstance(files, dict) or set(names) != set(files) | {MANIFEST}:
            raise ValueError('Manifest does not match archive contents')
        if not REQUIRED.issubset(files):
            raise ValueError('Required source files missing: ' + ', '.join(sorted(REQUIRED - set(files))))
        for name, expected in files.items():
            content = bundle.read(name)
            if len(content) != expected['bytes'] or hashlib.sha256(content).hexdigest() != expected['sha256']:
                raise ValueError('Checksum mismatch: ' + name)
        return len(files)


def create_release(root, output):
    root, output = root.resolve(), output.resolve()
    if output.exists():
        raise ValueError('Output already exists; choose a new filename: ' + str(output))
    files = sorted(source_files(root))
    names = {path.relative_to(root).as_posix() for path in files}
    if not REQUIRED.issubset(names):
        raise ValueError('Required source files missing: ' + ', '.join(sorted(REQUIRED - names)))
    output.parent.mkdir(parents=True, exist_ok=True)
    manifest = {'format': 1, 'createdAtUtc': datetime.now(timezone.utc).isoformat(),
                'source': 'working-tree snapshot; no Git needed for build', 'files': {}}
    try:
        with zipfile.ZipFile(output, 'x', compression=zipfile.ZIP_DEFLATED) as bundle:
            for path in files:
                name = path.relative_to(root).as_posix()
                content = path.read_bytes()
                info = zipfile.ZipInfo.from_file(path, name)
                if path.suffix == '.sh':
                    # Windows has no POSIX execute bits; keep release scripts runnable on the Linux VPS.
                    info.create_system = 3
                    info.external_attr = (stat.S_IFREG | 0o755) << 16
                info.compress_type = zipfile.ZIP_DEFLATED
                bundle.writestr(info, content)
                manifest['files'][name] = {'bytes': len(content), 'sha256': hashlib.sha256(content).hexdigest()}
            bundle.writestr(MANIFEST, json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
        count = verify_release(output)
        digest = hashlib.sha256(output.read_bytes()).hexdigest()
        output.with_suffix(output.suffix + '.sha256').write_text(digest + '  ' + output.name + '\n')
        return count
    except Exception:
        output.unlink(missing_ok=True)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--verify', type=Path)
    args = parser.parse_args()
    try:
        if args.verify:
            print('Verified source files:', verify_release(args.verify))
        elif args.output:
            count = create_release(Path(__file__).resolve().parent.parent, args.output)
            print('Created:', args.output, '| verified source files:', count)
        else:
            parser.error('Choose --output FILE.zip or --verify FILE.zip')
    except (ValueError, KeyError, OSError, zipfile.BadZipFile) as error:
        parser.exit(1, str(error) + '\n')


if __name__ == '__main__':
    main()
