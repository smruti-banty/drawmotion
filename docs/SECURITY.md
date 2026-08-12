# What must never be committed

This repo is **public**. Anything committed is permanently in the git history and visible
to anyone — deleting a file in a later commit does not remove it.

The app itself has no backend, no accounts and no API keys, so there is nothing secret in
the source. The risk is entirely about **credentials for the tooling** around it.

## Never commit

| Item | Why |
|---|---|
| GitHub tokens (`ghp_…`, `github_pat_…`) | A classic `ghp_` token carries `repo` scope across your **whole** account |
| Vercel tokens | Full control of the deployment |
| `.vercel/` | Holds `projectId` / `orgId`. Already gitignored — leave it that way |
| `.env`, `.env.local` | Standard secret location. Gitignored pre-emptively |
| `*.pem`, `*.key`, `id_rsa` | Private keys |
| `*.stackdump` | Windows crash dumps; can contain memory contents |

## Never paste a token into a command

Not into a git remote URL, not into a curl call. It persists in shell history and in any
session transcript, and then it has to be revoked. Use `gh auth login` (see
`docs/DEPLOY.md`) instead — no token ever touches the terminal.

**If a token is exposed anyway, revoke it immediately** — rotating is the only fix:
- GitHub classic → https://github.com/settings/tokens
- GitHub fine-grained → https://github.com/settings/personal-access-tokens

## Fine-grained vs classic tokens

A fine-grained PAT needs **Contents: Read and write** to push. Without it, the GitHub API
still reports `push: true` (that field reflects the *account's* role on the repo, not the
token's granted permissions), so the token looks fine but push fails with
`denied to <your-own-username>`. That error means a missing token permission, not a
missing account permission.

## Before committing

```bash
git status --short                                    # nothing unexpected staged
git ls-files | grep -E "\.vercel|\.env|stackdump"     # must return nothing
git grep -lIE "ghp_[A-Za-z0-9]{20}|github_pat_"       # must return nothing
```

## What is safe to commit

Everything currently tracked: `src/`, `docs/`, `README.md`, `CLAUDE.md`, `vercel.json`,
`vite.config.ts`, `package.json`, `package-lock.json`, `index.html`, `tsconfig.json`.

`vercel.json` holds only a rewrite rule — no identifiers, safe to commit. The production
URL and the repo URL are public by design.
