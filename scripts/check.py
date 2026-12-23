"""Validate the project routing and local documentation links without packages."""
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
errors = []
files = [root / (name + ".md") for name in "AGENTS BACKLOG TODO FUTURE PRODUCT README".split()]
files.extend((root / "docs").glob("*.md"))
for name in "orchestrator dev-agent implement-feature design-ui review-change improve-skill release".split():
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
