"""Exercise preparation and validation against a disposable local release history."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class Releases(unittest.TestCase):
    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True)

    def commit(self):
        self.git("add", ".")
        self.git("commit", "-qm", "fixture")

    def versions(self, number):
        (self.root / "package.json").write_text(json.dumps({"version": number}))
        (self.root / "package-lock.json").write_text(json.dumps(
            {"version": number, "packages": {"": {"version": number}}}))

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / "scripts").mkdir()
        shutil.copy(Path(__file__).with_name("release.py"), self.root / "scripts")
        self.git("init", "-q")
        self.git("config", "user.name", "Test")
        self.git("config", "user.email", "test@example.invalid")
        self.versions("0.1.9")
        self.commit()
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")

    def command(self, action, expected=None):
        result = subprocess.run([sys.executable, "scripts/release.py", action], cwd=self.root,
                                text=True, capture_output=True)
        if expected is None:
            self.assertNotEqual(result.returncode, 0)
        else:
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout.strip(), "Version " + expected)

    def test_releases(self):
        (self.root / "BACKLOG.md").write_text("Planning")
        self.commit()
        self.command("prepare", "0.1.9")
        self.command("check", "0.1.9")
        (self.root / "server.js").write_text("first")
        self.commit()
        self.command("check")  # Committed change without a bump.
        self.command("prepare", "0.1.10")
        self.command("prepare", "0.1.10")
        self.command("check")  # Uncommitted manifests.
        self.commit()
        (self.root / "server.js").write_text("fix")
        self.commit()
        (self.root / "BACKLOG.md").write_text("Reviewed")
        self.commit()
        self.command("prepare", "0.1.10")
        self.command("check", "0.1.10")
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")
        self.command("prepare", "0.1.10")  # Redeployment.
        (self.root / "public").mkdir()
        (self.root / "public" / "app.js").write_text("second")
        self.command("prepare", "0.1.11")
        self.commit()
        self.command("check", "0.1.11")

    def test_invalid_versions(self):
        for version in ["0.1.10-preview", "0.1.11", "0.1.09", "0.1.8"]:
            self.versions(version)
            self.commit()
            self.command("check")
            self.command("prepare")
        (self.root / "package.json").write_text('{"version":"0.1.10"}')
        self.commit()
        self.command("check")
        self.command("prepare")


if __name__ == "__main__":
    unittest.main()
