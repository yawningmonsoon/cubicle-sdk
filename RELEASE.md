# Releasing

The repository was made public on 2026-10-12 with a fresh history (step 2 below is done). The npm package is published by the owner (step 1).

## 1. The package (`js/`)

The version is in `js/package.json`, `pyproject.toml` and `cubicle_sdk/__init__.py`; `js/test/connect.test.mjs` refuses a difference.
The GitHub release carries the npm package under a fixed name, so the README's install line always takes the newest one.

```bash
npm run check
V=$(node -p "require('./js/package.json').version")
(cd js && npm pack --pack-destination /tmp) && mv "/tmp/cubicle-sdk-$V.tgz" /tmp/cubicle-sdk.tgz
gh release create "v$V" /tmp/cubicle-sdk.tgz --title "cubicle-sdk $V" --generate-notes
npm install -g https://github.com/yawningmonsoon/cubicle-sdk/releases/latest/download/cubicle-sdk.tgz && cubicle tools
```

npm registry, from the owner's account: `cd js && npm login && npm publish --access public`. Once `npm view cubicle-sdk version`
answers, the install lines become `npm install -g cubicle-sdk`.

## 2. The repository

The first commits of this repository carried a registry of private module locations. It is deleted from the tree but
remains in git history, so the repository must not be made public with its history. Publish a fresh history:

```bash
git checkout --orphan public && git add -A && git commit -m "cubicle-sdk v0.2.0"
git branch -M public main && git push --force origin main      # replaces the remote history: irreversible there
gh repo edit yawningmonsoon/cubicle-sdk --visibility public --accept-visibility-change-consequences
```

Keep a local bundle of the old history first: `git bundle create ../cubicle-sdk-private-history.bundle --all`.

## 3. PyPI (optional)

`python -m build && twine upload dist/*`. Until then the README installs from git.

## What to post

- `docs/article.md`: the article ("Your trading agent is hallucinating its backtest").
- `docs/walkthrough.md`: ten minutes from a strategy you found to a number you measured.
- `chronicle/2026-10-12-reverse-engineer/`: the recorded production run (GIF, transcripts).
