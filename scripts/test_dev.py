"""Release handoff tests in disposable Git repositories."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import dev


class Handoff(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.enterContext(patch.object(dev, 'ROOT', self.root))
        dev.git('init', '-q')
        dev.git('config', 'user.email', 'fixture@example.invalid')
        dev.git('config', 'user.name', 'Fixture')
        self.file = self.root / 'one'
        self.commit('base')
        self.base = dev.git('rev-parse', 'HEAD')
        dev.git('update-ref', 'refs/remotes/origin/staging', 'HEAD')

    def commit(self, value):
        self.file.write_text(value)
        dev.git('add', 'one')
        dev.git('commit', '-qm', value)

    def test_private_failure_and_compact_summary(self):
        def run(*args, stdout, **kwargs):
            stdout.write("Ran 18 tests in 2.1s\nFrames /tmp/fixture\nprivate sentinel\n")
            return dev.subprocess.CompletedProcess([], 0 if stdout.name.endswith("docs.log") else 1)

        with patch.object(dev.tempfile, "mkdtemp", return_value=str(self.root)), \
                patch.object(dev.subprocess, "run", run), patch("builtins.print") as output:
            with self.assertRaisesRegex(SystemExit, "workflow failed"):
                dev.verify([])
            printed = str(output.call_args_list)
            self.assertNotIn("private sentinel", printed)
            self.assertIn("Frames /tmp/fixture", printed)
            self.assertIn("Ran 18 tests", printed)

    def test_scoped_handoff(self):
        self.commit('candidate')
        with patch('builtins.print') as output:
            dev.connector()
        data = json.loads(output.call_args.args[0])
        self.assertEqual(data['expected_sha'], self.base)
        self.assertEqual(data['tree'], dev.git('rev-parse', 'HEAD^{tree}'))
        self.assertEqual(data['files'][0]['sha'], dev.git('rev-parse', 'HEAD:one'))
        self.file.write_text('pending edit')
        with self.assertRaises(SystemExit):
            dev.connector()
        self.commit('different parent')
        with self.assertRaises(SystemExit):
            dev.connector()

    def test_stale_gate(self):
        self.commit('local')
        local = dev.git('rev-parse', 'HEAD')
        self.commit('upstream')
        dev.git('update-ref', 'refs/remotes/origin/staging', 'HEAD')
        dev.git('switch', '--detach', '-q', local)
        original = dev.git
        with patch.object(dev, 'git', lambda cmd,*args: '' if cmd == 'fetch' else original(cmd,*args)):
            for published in (False, True):
                with self.assertRaises(SystemExit):
                    dev.gate(published)


if __name__ == '__main__':
    unittest.main()
