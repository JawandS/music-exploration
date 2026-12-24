"""Validate the project routing and local documentation links without packages."""
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
errors = []
files = [root / (name + ".md") for name in "AGENTS BACKLOG TODO FUTURE PRODUCT README".split()]
files.extend((root / "docs").glob("*.md"))
review = root / "docs/ui-review.md"
if not review.is_file():
    errors.append("Missing UI review instructions")
for role in ("orchestrator", "dev-agent", "implement-feature", "review-change", "release"):
    skill = root / "skills" / role / "SKILL.md"
    if skill.is_file() and "docs/ui-review.md" not in skill.read_text():
        errors.append(f"Missing UI review routing in {role}")
for role in ("orchestrator", "music-generation", "implement-feature", "review-change"):
    skill = root / "skills" / role / "SKILL.md"
    if skill.is_file() and "](../provider-check/SKILL.md)" not in skill.read_text():
        errors.append(f"Missing provider-check routing in {role}")
required = set("provider-check orchestrator planning-queue dev-agent implement-feature design-ui review-change improve-skill release".split())
for name in sorted(required | {p.parent.name for p in (root / "skills").glob("*/SKILL.md")}):
    path = root / "skills" / name / "SKILL.md"
    files.append(path)
    if path.exists() and not path.read_text().startswith(f"---\nname: {name}\ndescription: "):
        errors.append(f"Invalid skill header in {path}")
for path in files:
    if not path.is_file():
        errors.append(f"Missing {path}")
        continue
    for link in re.findall(r"\]\(([^)#]+)", path.read_text()):
        if "://" not in link and not (path.parent / link).exists():
            errors.append(f"Broken link in {path}: {link}")
if errors:
    sys.exit("\n".join(errors))
print(f"Checked {len(files)} documents")
