"""Deployment must not switch containers/current after a failed build."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parent / 'apply_release.sh'


class ApplyReleaseTests(unittest.TestCase):
    def test_failed_build_keeps_previous_release_and_does_not_call_up(self):
        with tempfile.TemporaryDirectory(prefix='alpha-apply-check-') as temporary:
            root = Path(temporary)
            release = root / 'releases/candidate'
            (release / 'deploy').mkdir(parents=True)
            (release / 'deploy/compose.vps.yml').write_text('services: {}')
            (root / '.env.vps').write_text('synthetic test env')
            previous = root / 'releases/previous'
            (root / 'current').symlink_to(previous)
            tools = root / 'tools'
            tools.mkdir()
            docker = tools / 'docker'
            docker.write_text('#!/bin/sh\nprintf "%s\\n" "$*" >> "$TRACE_FILE"\ncase "$*" in *"build frontend") exit 9;; esac\n')
            docker.chmod(0o755)
            trace = root / 'trace'
            env = {**os.environ, 'DEPLOY_ROOT': str(root), 'TRACE_FILE': str(trace), 'BUILD_RETRY_DELAY': '0',
                   'PATH': str(tools) + os.pathsep + os.environ['PATH']}
            result = subprocess.run(['bash', str(SCRIPT), str(release)], env=env, capture_output=True, text=True)
            self.assertEqual(result.returncode, 9)
            self.assertEqual(trace.read_text().count('build frontend'), 3)  # три попытки, код последней сохранён
            self.assertNotIn(' up ', trace.read_text())
            self.assertEqual(os.readlink(root / 'current'), str(previous))

    def test_transient_build_failure_is_retried_and_release_continues(self):
        with tempfile.TemporaryDirectory(prefix='alpha-retry-check-') as temporary:
            root = Path(temporary)
            release = root / 'releases/candidate'
            (release / 'deploy').mkdir(parents=True)
            (release / 'deploy/compose.vps.yml').write_text('services: {}')
            (root / '.env.vps').write_text('synthetic test env')
            tools = root / 'tools'
            tools.mkdir()
            docker = tools / 'docker'
            # Первая сборка backend падает (сеть реестра), вторая проходит.
            docker.write_text('#!/bin/sh\nprintf "%s\\n" "$*" >> "$TRACE_FILE"\n'
                              'case "$*" in *"build backend") if ! test -f "$SEEN"; then touch "$SEEN"; exit 1; fi;; esac\n')
            docker.chmod(0o755)
            curl = tools / 'curl'
            curl.write_text('#!/bin/sh\nexit 0\n')
            curl.chmod(0o755)
            trace = root / 'trace'
            env = {**os.environ, 'DEPLOY_ROOT': str(root), 'TRACE_FILE': str(trace), 'SEEN': str(root / 'seen'), 'BUILD_RETRY_DELAY': '0',
                   'PATH': str(tools) + os.pathsep + os.environ['PATH']}
            result = subprocess.run(['bash', str(SCRIPT), str(release)], env=env, capture_output=True, text=True)
            self.assertEqual(trace.read_text().count('build backend'), 2)  # одна неудача и одна успешная попытка
            self.assertIn('up -d', trace.read_text())  # после успешной сборки выкладка продолжилась
            if sys.platform.startswith('linux'):  # финальный `ln -T` есть только в GNU coreutils (VPS, CI)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(os.readlink(root / 'current'), str(release))

    def test_failed_health_after_restart_does_not_mark_release_current(self):
        with tempfile.TemporaryDirectory(prefix='alpha-restart-check-') as temporary:
            root = Path(temporary)
            release = root / 'releases/candidate'
            (release / 'deploy').mkdir(parents=True)
            (release / 'deploy/compose.vps.yml').write_text('services: {}')
            (root / '.env.vps').write_text('synthetic test env')
            previous = root / 'releases/previous'
            (root / 'current').symlink_to(previous)
            tools = root / 'tools'
            tools.mkdir()
            docker = tools / 'docker'
            docker.write_text('''#!/bin/sh
printf "%s\\n" "$*" >> "$TRACE_FILE"
case "$*" in
  *"restart frontend") touch "$RESTART_MARKER";;
  *" up "*) if test -f "$RESTART_MARKER"; then exit 17; fi;;
esac
''')
            docker.chmod(0o755)
            curl = tools / 'curl'
            curl.write_text('#!/bin/sh\nprintf "unexpected curl\\n" >> "$TRACE_FILE"\n')
            curl.chmod(0o755)
            trace = root / 'trace'
            env = {**os.environ, 'DEPLOY_ROOT': str(root), 'TRACE_FILE': str(trace),
                   'RESTART_MARKER': str(root / 'restarted'),
                   'PATH': str(tools) + os.pathsep + os.environ['PATH']}
            result = subprocess.run(['bash', str(SCRIPT), str(release)], env=env, capture_output=True, text=True)
            self.assertEqual(result.returncode, 17)
            self.assertIn('restart frontend', trace.read_text())
            self.assertNotIn('unexpected curl', trace.read_text())
            self.assertEqual(os.readlink(root / 'current'), str(previous))

    def test_rejects_directory_outside_release_root(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            unrelated = root / 'unrelated'
            unrelated.mkdir()
            result = subprocess.run(['bash', str(SCRIPT), str(unrelated)],
                                    env={**os.environ, 'DEPLOY_ROOT': str(root)}, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('Release must be inside', result.stderr)


if __name__ == '__main__':
    unittest.main()
