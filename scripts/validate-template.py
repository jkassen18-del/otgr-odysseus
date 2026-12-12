#!/usr/bin/env python3
"""Validate the language-agnostic AI repository template using Python's standard library."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = [
    "README.md",
    "AGENTS.md",
    ".github/copilot-instructions.md",
    ".github/agents/planner.agent.md",
    ".github/agents/implementer.agent.md",
    ".github/agents/reviewer.agent.md",
    ".agents/skills/engineering-workflow/SKILL.md",
]
errors = []

for relative in REQUIRED:
    path = ROOT / relative
    if not path.is_file():
        errors.append(f"Missing required file: {relative}")
        continue
    if path.stat().st_size == 0:
        errors.append(f"Required file is empty: {relative}")

for path in (ROOT / ".agents/skills").rglob("SKILL.md"):
    content = path.read_text(encoding="utf-8")
    if not content.startswith("---\n"):
        errors.append(f"{path.relative_to(ROOT)}: missing YAML frontmatter")
        continue
    match = re.match(r"^---\n(.*?)\n---\n", content, re.DOTALL)
    if not match:
        errors.append(f"{path.relative_to(ROOT)}: malformed frontmatter delimiters")
        continue
    frontmatter = match.group(1)
    if not re.search(r"(?m)^name:\s*\S+", frontmatter):
        errors.append(f"{path.relative_to(ROOT)}: missing skill name")
    if not re.search(r"(?m)^description:\s*\S+", frontmatter):
        errors.append(f"{path.relative_to(ROOT)}: missing skill description")

for path in (ROOT / ".github/agents").glob("*.agent.md"):
    content = path.read_text(encoding="utf-8")
    match = re.match(r"^---\n(.*?)\n---\n", content, re.DOTALL)
    if not match:
        errors.append(f"{path.relative_to(ROOT)}: missing or malformed frontmatter")
    elif not re.search(r"(?m)^name:\s*\S+", match.group(1)) or not re.search(
        r"(?m)^description:\s*\S+", match.group(1)
    ):
        errors.append(f"{path.relative_to(ROOT)}: name and description are required")

if errors:
    print("Template validation failed:")
    for error in errors:
        print(f" - {error}")
    sys.exit(1)

print(f"Template validation passed ({len(REQUIRED)} required files and agent/skill metadata).")
