Absolutely. Here’s a copy‑paste friendly guide you can save in your repo and use every time.

> **Where to save this:** create `docs/GIT_WORKFLOW.md` and paste the content below.

---

# Git Workflow – FunctionVisualizer

This is a minimal, reliable checklist to save all local work to GitHub (private repo **SDNel/FunctionVisualizer**) and common follow‑ups.

> **Project root:**
> `/Users/stanleynel/Documents/AP Courses/FunctionVisualizer`

---

## 0) One‑time setup (you’ve likely done this already)

```bash
# Go to project root
cd "/Users/stanleynel/Documents/AP Courses/FunctionVisualizer"

# Make sure you’re on main and the remote is correct
git init -b main
git remote remove origin 2>/dev/null || true
git remote add origin https://github.com/SDNel/FunctionVisualizer.git

# Optional: set your identity if not already set (global)
git config --global user.name  "Stanley Nelson"
git config --global user.email "you@example.com"

# Recommended: fast‑forward/rebase pulls (clean history)
git config --global pull.rebase true
```

---

## 1) Routine “save everything” (local commit + push to GitHub)

Run these **from the project root**:

```bash
cd "/Users/stanleynel/Documents/AP Courses/FunctionVisualizer"

# See what changed
git status

# Stage everything (adds, edits, deletes)
git add -A

# Commit with a clear message (edit the message as you like)
git commit -m "chore: snapshot – UI lab, Phase 4 work, GPT-5-High changes"

# Make sure your local main isn’t behind (rebase keeps history clean)
git pull --rebase origin main

# Push to GitHub
git push -u origin main

# Quick verification
git log --oneline -n 5
```

> **Tip:** If `git pull --rebase origin main` reports conflicts, fix them in your editor, then:
>
> ```bash
> git add -A
> git rebase --continue
> git push
> ```

---

## 2) “I just want a quick snapshot” (one‑liner)

From the project root:

```bash
git add -A && git commit -m "chore: snapshot $(date +%F_%H%M)" && git pull --rebase origin main && git push
```

If there’s “nothing to commit,” the commit step will tell you; that’s fine.

---

## 3) Branches (optional but recommended for larger changes)

```bash
# Create and switch to a feature branch
git checkout -b feature/ui-workspace-lab

# Work, then commit/push as usual
git add -A
git commit -m "feat(ui): workspace lab prototype"
git push -u origin feature/ui-workspace-lab

# When ready to merge into main:
git checkout main
git pull --rebase origin main
git merge --no-ff feature/ui-workspace-lab
git push
# (Optionally delete the branch)
git branch -d feature/ui-workspace-lab
git push origin --delete feature/ui-workspace-lab
```

---

## 4) Tag a checkpoint (e.g., before a demo)

```bash
git checkout main
git pull --rebase origin main
git tag -a v0.1.0 -m "MVP: Phase 1–4 + UI lab"
git push --tags
```

---

## 5) Ignore junk files (Mac/OS/editor artifacts)

Create or update `.gitignore` at the **project root**:

```
# macOS
.DS_Store
.AppleDouble
.LSOverride

# Node/npm (if you add tooling later)
node_modules/
dist/
.cache/

# Logs
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*

# Editor/OS
*.swp
*.swo
.idea/
.vscode/
```

To untrack files already committed (e.g., stray `.DS_Store`):

```bash
find . -name .DS_Store -print0 | xargs -0 git rm -f --cached
git commit -m "chore: remove tracked .DS_Store and add .gitignore"
git push
```

---

## 6) Pull updates safely (when you worked elsewhere)

```bash
cd "/Users/stanleynel/Documents/AP Courses/FunctionVisualizer"
git status
git add -A
git commit -m "wip: local changes before pulling"  # only if you have uncommitted changes
git pull --rebase origin main
```

---

## 7) Troubleshooting

* **“Repository not found”**
  The remote name or URL may be wrong:

  ```bash
  git remote -v
  git remote set-url origin https://github.com/SDNel/FunctionVisualizer.git
  ```

* **“Updates were rejected”** (remote changed)
  You need to rebase your local commits on top of remote:

  ```bash
  git pull --rebase origin main
  # resolve conflicts if any -> git add -A && git rebase --continue
  git push
  ```

* **Accidentally committed something**
  If not pushed:

  ```bash
  git reset --soft HEAD~1  # keep changes staged
  # or --mixed to keep changes unstaged
  ```

  If pushed, prefer a new commit that reverts:

  ```bash
  git revert <bad_commit_sha>
  git push
  ```

* **Large files (>100 MB)**
  GitHub blocks these; use Git LFS:

  ```bash
  brew install git-lfs
  git lfs install
  git lfs track "*.pdf"
  git add .gitattributes
  git add path/to/big.pdf
  git commit -m "docs: track big PDFs with LFS"
  git push
  ```

---

## 8) Ultra‑short “Daily Save” (copy/paste)

```bash
cd "/Users/stanleynel/Documents/AP Courses/FunctionVisualizer" && \
git add -A && \
git commit -m "chore: daily snapshot $(date +%F_%H%M)" && \
git pull --rebase origin main && \
git push && \
git log --oneline -n 3
```

---

If you want, I can also drop these commands into a small helper script at `tools/git-save.sh` so you can just run `bash tools/git-save.sh`.
