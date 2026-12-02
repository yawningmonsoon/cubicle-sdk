"""No key-shaped string in any file of the repo (fixtures and vendored manifests included), by the one pattern list
scripts/secret-patterns.json."""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PATTERNS = [(p["name"], re.compile(p["re"])) for p in json.loads((ROOT / "scripts" / "secret-patterns.json").read_text())["patterns"]]


def secrets_in(text: str) -> list[str]:
    return [n for n, r in PATTERNS if r.search(text)]


def test_the_patterns_catch_each_kind_of_key():
    assert secrets_in("tfn_live_" + "abcdefghijklmnop0123") == ["cubicle key (tfn_live_)"]
    assert secrets_in("-----BEGIN EC " + "PRIVATE KEY-----") == ["private key block"]


def test_no_file_of_the_repo_holds_a_key():
    files = subprocess.run(["git", "ls-files", "--cached", "--others", "--exclude-standard"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
    hits = []
    for f in files:
        p = ROOT / f
        try:
            b = p.read_bytes()
        except OSError:  # reason: a listed path removed since
            continue
        if b"\0" in b or len(b) > 4_000_000:
            continue
        h = secrets_in(b.decode("utf-8", "replace"))
        if h:
            hits.append(f"{f}: {', '.join(h)}")
    assert hits == []


def test_the_python_package_ships_the_manifests():
    from importlib import resources
    names = {p.name for p in resources.files("cubicle_sdk.gen").iterdir()}
    assert {"sdk-manifest.json", "coord-op-index.json"} <= names
