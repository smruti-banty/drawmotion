# Deploying and pushing changes

Live: https://drawmotion-seven.vercel.app
Repo: https://github.com/smruti-banty/drawmotion

## Before you push

```bash
npm test          # 123 tests must pass
npm run build     # typecheck + build must succeed
```

`npm run build` runs `tsc --noEmit` but **not** the tests, so run both.

## Pushing to GitHub

```bash
git add -A
git commit -m "type(scope): description"
git push
```

Commit author must be `smruti-banty <srnayak165@gmail.com>`. This is set **repo-locally**
so it doesn't disturb the work identity in other repos:

```bash
git config user.name  "smruti-banty"
git config user.email "srnayak165@gmail.com"
```

Check with `git log -1 --format="%an <%ae>"` if a commit looks wrong.

### Auth note

The machine's global git credentials and `gh` CLI are signed in as a **different, work
account**, which does not have push access here. A push that fails with
`Permission ... denied to <other-user>` is that mismatch — not a code problem.

Fix it once, properly:

```bash
gh auth login --hostname github.com --git-protocol https --web   # as smruti-banty
gh auth switch --user smruti-banty
```

Do **not** paste a token into a command or a URL. It lands in shell history and in any
transcript, and has to be revoked afterwards.

## Deploying to Vercel

```bash
npx vercel --prod
```

The CLI is already authenticated as `smruti-banty`. Omit `--prod` for a throwaway preview
URL.

**GitHub is not linked to Vercel.** Pushing to `main` does *not* redeploy — the two can
drift. To get push-to-deploy:

```bash
npx vercel git connect
```

### Two settings that must stay as they are

1. **`vite.config.ts` → `base: '/'`**
   Vercel serves from the domain root. With `'./'`, asset paths resolve relative to the
   current URL, so a nested route requests `/some/route/assets/index.js`, gets the HTML
   fallback instead of JavaScript, and the app dies with a MIME-type error.

2. **`vercel.json` → the rewrite**
   ```json
   { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
   ```
   This is a client-side app with no server routes. Without the rewrite, refreshing or
   deep-linking any non-root path 404s.

Verify a deploy actually works — a 200 on `/` alone doesn't prove it:

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://drawmotion-seven.vercel.app/
curl -s -o /dev/null -w "%{http_code}\n" https://drawmotion-seven.vercel.app/some/deep/route
```

Both must be 200. The second one is the rewrite.

## Why not GitHub Pages

Pages serves from `/drawmotion/`, needing `base: './'`, and has no rewrite rules — so deep
links 404 with no way to fix it. Vercel also brings Brotli on the CDN, which matters: the
Excalidraw bundle is over 500 kB (the build warns about this; it's expected).
