"""Publish scoped planning edits, or queue them while a release holds staging."""
import argparse
import difflib
import fcntl
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import review_ui

ROOT = Path(__file__).resolve().parents[1]
DOCS = ("BACKLOG.md", "TODO.md", "FUTURE.md", "PRODUCT.md")
EMPTY = "No approved work remains."


def require(condition, message):
    if not condition:
        raise ValueError(message)


def git(*args, cwd=ROOT):
    return subprocess.run(["git", *args], cwd=cwd, text=True,
                          stdout=subprocess.PIPE, check=True).stdout.rstrip("\n")


def batches(text):
    require(text.splitlines()[:1] == ["# Approved work"], "Check the BACKLOG.md title.")
    items = {}
    for section in re.split(r"(?m)(?=^## )", text)[1:]:
        match = re.match(r"## (R[1-9][0-9]*) · (.+)", section)
        require(match, "Expected ## R<number> · Title for every batch.")
        key = match[1]
        require(key not in items, f"Duplicate batch {key}.")
        items[key] = section.rstrip()
    require(not items or EMPTY not in text.splitlines(), "Remove the empty backlog marker.")
    return items


def edit(docs, change):
    require(isinstance(change, dict) and change.get("file") in DOCS,
            "Only planning documents can be edited.")
    name = change["file"]
    old = docs[name]
    keys = set(change)
    require(all(isinstance(v, str) for v in change.values()), "Expected text fields.")
    if keys == {"file", "append"}:
        block = change["append"].strip()
        require(block, "Empty addition.")
        if "\n" + block + "\n" in "\n" + old:
            return
        if name == DOCS[0] and block.startswith("## "):
            old = old.removesuffix(EMPTY + "\n")
        new = old.rstrip() + "\n\n" + block
    elif keys == {"file", "find", "replace"}:
        target = change["find"].strip("\n")
        lines = "\n" + old
        needle = "\n" + target + "\n"
        require(target.strip() and lines.find(needle) == lines.rfind(needle) >= 0,
                f"Missing or ambiguous lines in {name}. Reconcile with staging.")
        replacement = change["replace"].strip("\n")
        new = lines.replace(needle, "\n" + (replacement + "\n" if replacement else ""), 1)[1:]
    elif name == DOCS[0] and keys == {"file", "close", "scope"}:
        key = change["close"]
        items = batches(old)
        if key not in items:
            return
        require(items[key] == change["scope"], f"{key} changed since dispatch. Review before closing.")
        del items[key]
        intro = re.split(r"(?m)^## ", old, maxsplit=1)[0].rstrip()
        new = intro + "\n\n" + ("\n\n".join(items.values()) or EMPTY)
    else:
        raise ValueError("Expected append or exact find and replace.")
    require(new.strip() and not re.search(r"(?m)^(<<<<<<<|=======|>>>>>>>)", new),
            f"Invalid content in {name}.")
    docs[name] = new.rstrip() + "\n"


def save(queue, changes):
    with tempfile.NamedTemporaryFile(mode="w", dir=queue.parent, delete=False) as tmp:
        json.dump(changes, tmp, ensure_ascii=False, indent=2)
        tmp.flush()
        os.fsync(tmp.fileno())
    os.replace(tmp.name, queue)


def ready(base):
    require(git("branch", "--show-current") == "staging", "Run from shared staging.")
    require(not git("status", "--porcelain", "--", *DOCS), "Reconcile local planning edits first.")
    require(git("merge-base", "HEAD", base) == git("rev-parse", "HEAD"),
            "Local staging has unpublished changes.")


def publish(base, docs, changed, message):
    require(message.strip(), "Supply a commit message.")
    ready(base)
    # No application files, local secrets or unrelated index changes enter this commit.
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "plan"
        git("worktree", "add", "-q", "--detach", str(path), base)
        try:
            for name in changed:
                target = path / name
                require(target.is_file() and not target.is_symlink(), f"Unsafe path {name}.")
                target.write_text(docs[name])
            git("diff", "--check", cwd=path)
            subprocess.run([sys.executable, "scripts/check.py"], cwd=path, check=True)
            git("commit", "-q", "--only", "-m", message, "--", *changed, cwd=path)
            sha = git("rev-parse", "HEAD", cwd=path)
            require(git("rev-parse", "HEAD^", cwd=path) == base and
                    set(git("diff", "--name-only", base, sha, cwd=path).splitlines()) == changed,
                    "Unexpected planning commit. Nothing pushed.")
            ready(base)
            git("push", "origin", sha + ":refs/heads/staging", cwd=path)
        finally:
            git("worktree", "remove", "--force", str(path))
    print("Published staging", sha)
    if git("branch", "--show-current") == "staging" and not git("status", "--porcelain"):
        try:
            git("merge", "--ff-only", sha)
            return
        except subprocess.CalledProcessError:
            pass
    print("Local checkout left alone. Fast-forward when clean.")


def run(args, queue):
    cmd = args.command
    held = queue.exists()
    if cmd == "hold":
        if not held:
            save(queue, [])
        print("Planning held. New changes queue locally.", queue)
        return
    if cmd == "resume" and not held:
        print("No hold to release.")
        return
    pending = json.loads(queue.read_text()) if held else []
    require(isinstance(pending, list), "Invalid planning queue.")
    if cmd == "resume" and not pending:
        queue.unlink()
        print("Resumed. No pending edits.")
        return
    require(git("branch", "--show-current") == "staging", "Run from shared staging.")
    git("fetch", "--quiet", "origin", "refs/heads/staging:refs/remotes/origin/staging")
    base = git("rev-parse", "origin/staging")
    before = {name: git("show", f"{base}:{name}") + "\n" for name in DOCS}
    docs = before.copy()
    if held:
        print(f"Hold active, {len(pending)} pending edits in {queue}")
    for change in pending:
        edit(docs, change)
    if cmd == "read":
        print("Published staging", base, git("status", "-sb"), sep="\n")
        for name in DOCS:
            print(name, "(queued)" if docs[name] != before[name] else "", "\n" + docs[name])
        return
    if cmd == "dispatch":
        require(not held, "Release hold active. Do not dispatch unpublished changes.")
        ready(base)
        items = batches(docs[DOCS[0]])
        require(all(key in items for key in args.ids), "Dispatch only approved IDs on staging.")
        print(f"Music Orchestrator dispatch {', '.join(args.ids)} at staging {base}. "
              "Read AGENTS.md and current BACKLOG.md. Respect scope and pauses. "
              "For UI follow docs/ui-review.md. Name the step removed, test recovery and send committed phone evidence before merge. "
              "Report completion or blockers directly to Music Orchestrator.")
        return
    if cmd in ("publish", "close") and not held:
        ready(base)
    incoming = []
    message = "Apply queued planning decisions"
    if cmd == "close":
        require(re.fullmatch(r"[0-9a-f]{7,40}", args.base), "Supply the dispatch SHA.")
        git("merge-base", "--is-ancestor", args.base, base)
        approved = batches(git("show", args.base + ":BACKLOG.md"))
        for key in args.ids:
            require(key in approved, f"{key} absent at dispatch.")
            incoming.append({"file": DOCS[0], "close": key, "scope": approved[key]})
        for name, resolved in (("TODO.md", args.todo), ("FUTURE.md", args.future)):
            for item in resolved:
                require(item.strip() and "\n" not in item, "Supply one exact bullet without its dash.")
                incoming.append({"file": name, "find": "- " + item, "replace": ""})
        message = "Close verified work " + ", ".join(args.ids)
    elif cmd in ("publish", "preview"):
        raw = sys.stdin.read()
        incoming = [{"file": args.file, "append": raw}] if args.file else json.loads(raw)
        require(isinstance(incoming, list) and incoming, "Supply a nonempty edit list.")
        require(all(isinstance(c, dict) and "close" not in c for c in incoming), "Use close for completion.")
        if cmd == "publish":
            message = args.message
    additions = []
    for change in incoming:
        previous = docs.copy()
        edit(docs, change)
        if docs != previous:
            additions.append(change)
    batches(docs[DOCS[0]])
    if cmd == "close" and args.apply and additions:
        review_ui.verify(args.base, base)
    if cmd == "close" and not args.apply:
        print("Remaining backlog:", ", ".join(batches(docs[DOCS[0]])) or "empty")
        for name in ("TODO.md", "FUTURE.md"):
            print(name, "\n".join(docs[name].splitlines()[1:]).strip() or "empty", sep="\n")
    changed = {name for name in DOCS if docs[name] != before[name]}
    for name in sorted(changed):
        print("".join(difflib.unified_diff(before[name].splitlines(True), docs[name].splitlines(True),
                                            name, name)), end="")
    if cmd == "preview" or (cmd == "close" and not args.apply):
        print("Preview only.")
    elif held and cmd != "resume":
        save(queue, pending + additions)
        print("Queued edits:", len(additions), "Staging unchanged.")
    else:
        if changed:
            publish(base, docs, changed, message)
        else:
            print("Already current.")
        if cmd == "resume":
            queue.unlink()
            print("Planning resumed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="command", required=True)
    actions.add_parser("hold", help="Queue planning changes during a release.")
    actions.add_parser("resume", help="Revalidate and publish the queue in one staging commit.")
    actions.add_parser("read", help="Show published plans with queued edits.")
    actions.add_parser("dispatch", help="Print a handoff without sending.").add_argument("ids", nargs="+")
    close = actions.add_parser("close", help="Preview completion against original scope.")
    close.add_argument("ids", nargs="+")
    close.add_argument("--base", required=True, help="Dispatch SHA")
    for kind in ("todo", "future"):
        close.add_argument("--" + kind, action="append", default=[], metavar="TEXT",
                           help="Remove one resolved bullet by exact text without its dash. Repeat as needed.")
    close.add_argument("--apply", action="store_true", help="Publish or queue the completion.")
    push = actions.add_parser("publish", help="Publish or queue a Markdown append or JSON edits.")
    push.add_argument("message")
    for action in (push, actions.add_parser("preview", help="Check edits without publishing.")):
        action.add_argument("file", nargs="?", choices=DOCS)
    args = parser.parse_args()
    require(not any(os.getenv(k) for k in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR")),
            "Run outside Git hooks with normal repository settings.")
    folder = Path(git("rev-parse", "--path-format=absolute", "--git-common-dir")) / "music-planning"
    folder.mkdir(mode=0o700, exist_ok=True)
    with (folder / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        run(args, folder / "queue.json")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
