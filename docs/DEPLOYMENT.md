# Deploying BD Cut 3

BD Cut 3 is a static Next.js site: `npm ci && npm run build` exports it to `out/`
(`output: "export"` in `next.config.ts`). There is no application server to run.

The repository includes `vercel.json` for Vercel deployment. The build does not
depend on a Manus website or runtime.

## Cross-origin isolation: the one requirement

FFmpeg's fast multi-threaded engine needs `SharedArrayBuffer`, which browsers
only allow on a page that is cross-origin isolated. The host must send these
headers on every page:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Without them BD Cut 3 still works, but every export uses the single-threaded
engine and is slower. Both FFmpeg cores, their worker, fonts, models, and app
images are bundled and served from this site's own origin.

Check a deployment with:

```bash
node scripts/deploy/check-deploy.mjs https://your-site.example [--expect-commit <sha>]
```

It requests the page, a hashed script, the preloaded font, the FFmpeg worker
chunk, the locally bundled engine WASM, the trailing-slash redirect and a 404,
and checks the headers, MIME types and caching on each. With
`--expect-commit`, it also checks that the site serves that commit (each
build stamps it in `<meta name="reframe-build">`), which catches a stale
deploy. It exits 0 when everything passes, 1 on a failure, 3 when the
deployment needs a login and 4 when it can't be reached. In the browser
console on the site, `crossOriginIsolated` should be `true`.

`deploy-smoke.yml` runs this check on every pull request against a local
build, and against each Netlify deploy preview once Netlify reports it
ready.

## The other headers

Every host sends the same set (`netlify.toml`, `public/_headers` and
`vercel.json`, kept identical by `src/lib/tests/deployConfig.test.ts`):

- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy` and `Permissions-Policy` (no camera, microphone or
  location).
- `Cross-Origin-Resource-Policy: same-origin`: other sites can't embed
  Reframe's files.
- `Content-Security-Policy: base-uri 'self'; object-src 'none';
  frame-ancestors 'none'; form-action 'self'`. It has no fetch directives,
  so it can't block the FFmpeg cores or analytics; it stops framing,
  plugins, `<base>` hijacking and off-site form posts.
- `Cache-Control: public, max-age=31536000, immutable` on `/_next/static/*`
  and versioned `/ffmpeg/*` assets. Pages are revalidated on every visit.

## Vercel (recommended for this repository)

`vercel.json` sets the install command (`npm ci`), build command (`npm run
build`) and required response headers. It intentionally does not set
`outputDirectory`: with `output: "export"`, Next.js creates `out/` and Vercel
should detect the static export automatically.

1. Import the private GitHub repository into the intended Vercel project.
2. Keep the Next.js framework preset and use Node.js 22.x.
3. Use `npm ci` and `npm run build`; clear any Output Directory override in the Vercel dashboard and leave it at the framework default.
4. Configure optional telemetry variables only if telemetry is desired; leave them unset to disable it.

If a deployment ends with `NEXT_NO_ROUTES_MANIFEST` and points to
`/out/routes-manifest.json`, remove the Output Directory override from both
Project Settings and `vercel.json`. Vercel's Next.js guidance says not to
override this setting for static exports, even though the generated files are
in `out/`.

Optional environment variables (Site settings → Environment variables):

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Optional canonical origin for Open Graph/Twitter metadata; when unset, the Vercel deployment URL is used |
| `NEXT_PUBLIC_DATADOG_APPLICATION_ID`, `NEXT_PUBLIC_DATADOG_CLIENT_TOKEN` | Datadog RUM. Leave unset for no telemetry. See [DATADOG.md](DATADOG.md) |
| `NEXT_PUBLIC_DATADOG_ENV` | Override the telemetry environment, or `off` |

Vercel's `VERCEL_ENV` and `VERCEL_GIT_COMMIT_SHA` variables are read at build
time to stamp the build commit and identify production versus preview builds.

### Netlify CLI

```bash
npm ci
NEXT_PUBLIC_DATADOG_ENV=off npm run build
npx netlify-cli deploy --dir out          # draft URL
npx netlify-cli deploy --dir out --prod   # production (maintainers only)
```

## Offline support (service worker)

`public/sw.js` lets the editor open and export without a connection once it
has been used online. `npm run build` ends with
`scripts/build-sw-manifest.mjs`, which writes the list of files to
precache, and a version hash of their contents, into `out/sw.js`. Every
deploy that changes the site therefore changes `sw.js`, which is how
browsers notice the update. Visitors get a "Reload" notice; the page
never reloads by itself.

- Serve `/sw.js` with `Cache-Control: no-cache`, so browsers always check
  it for updates. `netlify.toml`, `public/_headers` and `vercel.json` all
  do this.
- Cached pages keep the headers they were served with, COOP/COEP included,
  so offline behaves like online. Fix isolation on the host, not in the
  worker.
- The FFmpeg core files are cached from this site's `/ffmpeg/` paths and still
  pass their SRI checks. User videos and exports are never cached.
- Development builds (`npm run dev`) don't register the worker.

## Other static hosts

| Host | Headers | Notes |
|---|---|---|
| Cloudflare Pages | Already handled: `public/_headers` is copied to `out/_headers`, which Cloudflare Pages reads too | Build: `bun run build`, output: `out` |
| Vercel | `vercel.json` in the repository sets the same headers | Framework preset Next.js, build `npm run build`; do not override Output Directory |
| GitHub Pages | **Not possible**: GitHub Pages can't send custom headers | Works, single-threaded only |
| Any static server | Configure COOP/COEP on the server | `scripts/serve-isolated.mjs` is a small example used by the tests |

## Checking a build locally

```bash
npm ci
NEXT_PUBLIC_DATADOG_ENV=off npm run build
node scripts/serve-isolated.mjs        # http://127.0.0.1:4173, isolated
ISOLATED=0 node scripts/serve-isolated.mjs 4174   # without isolation
```


## Background worker authentication

The VPS background jobs API is private-use. `deploy/install-worker-vps.sh` creates `/etc/bd-studios-vps/auth.env` interactively when absent, with default username `@bangdjack.real` and a hidden password prompt. The file is mode 600 and is loaded by both the jobs API and worker systemd units; credentials are never part of the repository or static frontend. `POST /api/auth/login`, `POST /api/auth/logout`, and `GET /api/auth/me` manage the HttpOnly session cookie. Job upload, status, and download endpoints require that session. HTTPS requests receive a Secure cookie; direct HTTP/IP access uses SameSite=Lax.
