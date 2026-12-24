"""Run planning commands only against disposable local staging repositories."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import zlib
from pathlib import Path


class Planning(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "local"
        self.remote = self.root.parent / "remote.git"
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        self.env.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
        (self.root / "scripts").mkdir(parents=True)
        shutil.copy(Path(__file__).with_name("plan.py"), self.root / "scripts")
        shutil.copy(Path(__file__).with_name("review_ui.py"), self.root / "scripts")
        (self.root / "scripts/check.py").write_text(
            'from pathlib import Path\nassert "INVALID" not in Path("TODO.md").read_text()\n')
        self.git("init", "-q", "-b", "staging")
        (self.root / ".gitignore").write_text("__pycache__/\n")
        self.git("config", "user.name", "Planning Test")
        self.git("config", "user.email", "test@example.invalid")
        self.backlog = self.root / "BACKLOG.md"
        self.backlog.write_text("# Approved work\n\n## R1 · First\n\nOriginal.\n\n## R10 · Other\n\nKeep.\n")
        for name in ("PRODUCT.md", "TODO.md", "FUTURE.md"):
            (self.root / name).write_text("# " + name + "\n")
        self.git("add", ".")
        self.git("commit", "-qm", "Initial")
        self.base = self.git("rev-parse", "HEAD")
        self.git("clone", "-q", "--bare", ".", str(self.remote))
        self.git("remote", "add", "origin", str(self.remote))
        self.queue = self.root / ".git/music-planning/queue.json"

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, env=self.env, text=True).strip()

    def published(self):
        return self.git("--git-dir=" + str(self.remote), "rev-parse", "staging")

    def plan(self, *args, data="", fails=False, root=None):
        result = subprocess.run([sys.executable, "scripts/plan.py", *args], cwd=root or self.root,
                                env=self.env, input=data, text=True, capture_output=True)
        self.assertEqual(result.returncode, int(fails), result.stdout + result.stderr)
        return result.stderr if fails else result.stdout

    def change_scope(self):
        self.backlog.write_text(self.backlog.read_text().replace("Original.", "Expanded."))
        self.git("commit", "-qam", "Updated scope")
        self.git("push", "-q", "origin", "staging")

    def test_exact_id_dry_run_retry_and_empty(self):
        args = ("close", "R1", "--base", self.base)
        self.plan(*args)
        self.assertEqual(self.published(), self.base)
        self.plan(*args, "--apply")
        self.assertEqual(self.backlog.read_text(), "# Approved work\n\n## R10 · Other\n\nKeep.\n")
        self.assertIn("Already current", self.plan(*args, "--apply"))
        self.plan("close", "R10", "--base", self.base, "--apply")
        self.assertIn("No approved work remains.", self.backlog.read_text())
        self.plan("publish", "New", "BACKLOG.md", data="## R11 · New")
        self.assertNotIn("No approved work remains.", self.backlog.read_text())

    def test_review_and_prune_all_lists(self):
        self.plan("hold")
        self.plan("publish", "Review", "TODO.md", data="- Listen\n- Check keyboard")
        self.plan("publish", "Later", "FUTURE.md", data="- Replay\n- Analytics")
        args = ("close", "R1", "--base", self.base)
        preview = self.plan(*args)
        for text in ("Remaining backlog: R10", "- Listen", "- Replay"):
            self.assertIn(text, preview)
        before = self.queue.read_text()
        self.plan(*args, "--todo", "Listen", "--future", "Changed", "--apply", fails=True)
        self.assertEqual(before, self.queue.read_text())
        self.plan(*args, "--todo", "Listen", "--future", "Replay", "--apply")
        self.plan("resume")
        self.assertEqual((self.root / "TODO.md").read_text(), "# TODO.md\n\n- Check keyboard\n")
        self.assertEqual((self.root / "FUTURE.md").read_text(), "# FUTURE.md\n\n- Analytics\n")
        self.assertNotIn("## R1 ·", self.backlog.read_text())
        self.assertEqual(self.git("rev-parse", "HEAD^"), self.base)

    def test_scope_change_stops_entire_batch(self):
        self.change_scope()
        current = self.published()
        self.assertIn("changed", self.plan("close", "R10", "R1", "--base", self.base, "--apply", fails=True))
        self.assertEqual(current, self.published())

    def test_dispatch_only_approved_published_work(self):
        message = self.plan("dispatch", "R1").strip()
        self.assertIn(self.base, message)
        self.assertIn("R1", message)
        self.assertIn("docs/ui-review.md", message)
        self.assertIn("docs/workflow.md", message)
        self.assertLessEqual(len(message), 160)
        self.plan("dispatch", "R11", fails=True)
        self.git("commit", "--allow-empty", "-qm", "Not pushed")
        self.assertIn("unpublished", self.plan("dispatch", "R1", fails=True))

    def review(self, *args, fails=False, root=None):
        result = subprocess.run([sys.executable, "scripts/review_ui.py", *args],
                                cwd=root or self.root, env=self.env, text=True, capture_output=True)
        self.assertEqual(result.returncode, int(fails), result.stdout + result.stderr)
        return result.stderr if fails else result.stdout

    def test_ui_handoff_across_worktrees_and_scope_changes(self):
        def frame(width):
            def chunk(name, data):
                return (struct.pack(">I", len(data)) + name + data
                        + struct.pack(">I", zlib.crc32(name + data)))
            path = self.root.parent / f"{width}.png"
            path.write_bytes(b"\x89PNG\r\n\x1a\n" +
                             chunk(b"IHDR", struct.pack(">IIBBBBB", width, 640, 8, 0, 0, 0, 0)) +
                             chunk(b"IDAT", zlib.compress(bytes((width + 1) * 640))) +
                             chunk(b"IEND", b""))
            return str(path)

        self.review("check", self.base, "HEAD")
        (self.root / "public").mkdir()
        screen = self.root / "public/index.html"
        screen.write_text("Radio")
        self.git("add", "public")
        self.git("commit", "-qm", "UI candidate")
        self.git("push", "-q", "origin", "staging")
        sha = self.published()
        close = ("close", "R1", "--base", self.base, "--apply")
        self.assertIn("Missing UI review", self.plan(*close, fails=True))
        self.assertEqual(sha, self.published())
        self.review("check", self.base, "HEAD", fails=True)
        small, normal = frame(320), frame(390)
        approve = ("approve", sha, "--finding", "Settings returns to the playing track")
        self.review(*approve, small, fails=True)
        self.review(*approve, normal, str(screen), fails=True)
        work = self.root.parent / "candidate"
        self.git("worktree", "add", "-q", "--detach", str(work), sha)
        self.review(*approve, small, normal)
        self.review("check", self.base, "HEAD", root=work)
        self.plan("publish", "Notes", "TODO.md", data="Check device")
        self.plan(*close)
        self.assertNotIn("R1 ·", self.backlog.read_text())
        screen.write_text("Another control")
        self.assertIn("pending runtime", self.review("check", self.base, "HEAD", fails=True))
        self.git("commit", "-qam", "Changed UI")
        self.assertIn("Missing UI review", self.review("check", self.base, "HEAD", fails=True))

    def test_unrelated_index_and_private_files(self):
        (self.root / "other").write_text("in progress")
        self.git("add", "other")
        self.plan("publish", "Feedback", "TODO.md", data="Owner question")
        self.assertEqual(self.git("diff", "--cached", "--name-only"), "other")
        self.assertEqual(self.git("diff", "--name-only", self.base, self.published()), "TODO.md")
        self.assertEqual(self.git("rev-parse", "HEAD"), self.base)

    def test_dirty_wrong_branch_and_invalid_targets(self):
        self.plan("publish", "Bad", data='[{"file":"server.js","append":"no"}]', fails=True)
        self.plan("publish", "Bad", "TODO.md", data="INVALID", fails=True)
        self.backlog.write_text(self.backlog.read_text() + "Uncommitted\n")
        self.plan("close", "R1", "--base", self.base, "--apply", fails=True)
        self.git("switch", "-qc", "batch/R10")
        self.plan("publish", "Bad", "TODO.md", data="owner", fails=True)
        self.assertEqual(self.published(), self.base)

    def test_hold_from_worktree_then_single_commit(self):
        work = self.root.parent / "dev"
        self.git("worktree", "add", "-q", "-b", "batch/R10", str(work))
        self.plan("hold", root=work)
        self.plan("preview", "TODO.md", data="Preview only")
        self.plan("publish", "New", "BACKLOG.md", data="## R2 · Later")
        self.plan("hold")
        self.plan("publish", "Repeat", "BACKLOG.md", data="## R2 · Later")
        self.plan("close", "R10", "--base", self.base, "--apply")
        self.plan("publish", "Owner", "TODO.md", data="Decision?")
        self.plan("dispatch", "R2", fails=True)
        self.assertIn("Later", self.plan("read"))
        self.assertEqual(len(json.loads(self.queue.read_text())), 3)
        self.assertEqual(self.published(), self.base)
        self.assertEqual(self.git("status", "--porcelain"), "")
        self.change_scope()
        before = self.published()
        self.plan("resume")
        self.assertFalse(self.queue.exists())
        self.assertEqual(self.git("rev-parse", "HEAD^"), before)
        self.assertEqual(self.git("rev-parse", "HEAD"), self.published())
        self.assertIn("Expanded.", self.backlog.read_text())
        self.assertNotIn("R10", self.backlog.read_text())
        self.assertIn("R2", self.backlog.read_text())
        self.assertNotIn("Preview only", (self.root / "TODO.md").read_text())
        self.assertIn("No hold", self.plan("resume"))

    def test_concurrent_writers_and_rejected_push(self):
        self.plan("hold")
        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(lambda i: self.plan("publish", "Review", "TODO.md", data=f"Choice {i}"),
                          range(3)))
        self.assertEqual(len(json.loads(self.queue.read_text())), 3)
        hook = self.remote / "hooks/pre-receive"
        hook.write_text("#!/bin/sh\nexit 1\n")
        hook.chmod(0o700)
        self.plan("resume", fails=True)
        self.assertTrue(self.queue.exists())
        self.assertEqual(self.published(), self.base)
        hook.unlink()
        self.plan("resume")
        published = (self.root / "TODO.md").read_text()
        for i in range(3):
            self.assertEqual(published.count(f"Choice {i}"), 1)

    def test_conflict_retains_queue_and_published_work(self):
        self.plan("hold")
        self.plan("publish", "New", "TODO.md", data="Review")
        self.plan("close", "R1", "--base", self.base, "--apply")
        self.change_scope()
        head = self.published()
        pending = self.queue.read_bytes()
        self.plan("resume", fails=True)
        self.assertEqual(pending, self.queue.read_bytes())
        self.assertEqual(head, self.published())

    def test_exact_replacement_and_bad_ids(self):
        self.plan("publish", "Decision", data=json.dumps([
            {"file":"BACKLOG.md","find":"Original.","replace":"Revised."},
            {"file":"PRODUCT.md","append":"Approved."}]))
        self.assertIn("Revised.", self.backlog.read_text())
        self.assertIn("Approved.", (self.root / "PRODUCT.md").read_text())
        self.plan("publish", "Dup", "BACKLOG.md", data="## R1 · Again", fails=True)
        self.plan("publish", "Partial", data='[{"file":"BACKLOG.md","find":"Revis","replace":"x"}]', fails=True)


if __name__ == "__main__":
    unittest.main()
