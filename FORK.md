# This fork (harsipsum/open-crm)

Fork of [every-app/open-crm](https://github.com/every-app/open-crm). Two lines live here, and they are not the same app.

| Branch | App | Manifest | Where it runs |
|---|---|---|---|
| `crm-live` | OpenCRM | `id: "crm"`, features `google`, `microsoft`, `erasure` | `crm.apps.ralveto.com` (Worker `every-hamzashaikh-crm`, Cloudflare account 041a) |
| `main` | Star CRM white label | `id: "viscrm"`, `name: "Star CRM"` | Star OS builds only |

## crm.apps.ralveto.com deploys only from `crm-live`

- `crm-live` is `9cecd93aad609fdeff96084fcca7de3d7add53d1` ("Agent context: pass Ctrl/Cmd+K and Ctrl/Cmd+J up to the framing page"). That is upstream `c917e6f` (Every App 0.3.0-rc.14 pin) plus the two agent-context commits `7e75899` and `9cecd93`.
- Live version: `8816d591-c015-400b-babc-299c1544be00`, first deployed 2026-11-19 09:49:48Z with message "everyapp 0.3.0 crm". It is still 100% live as of 29 Nov 2026.
- Never deploy `main` to crm. It would ship the Star CRM white label, with a different id and name, in place of OpenCRM.
- To change crm, branch off `crm-live`, merge back into `crm-live`, deploy from a clean `crm-live` checkout, and put the git SHA in the version message. Move `crm-live` only when crm is deployed, so the branch always equals what runs.
- Deploy with `everyapp-ship` on t3-vps (HarsOS `projects/okabe/tools/everyapp-ship`), from a clean `crm-live` checkout with its dependencies installed, and point it at your Every App checkout's CLI: `EVERYAPP_BIN=<every-app checkout>/packages/cli/bin/everyapp.js everyapp-ship .` (the CLI pinned here can't update the Gateway; see AGENTS.md, "Every App"). It refuses a dirty tree or a HEAD that isn't on `origin/crm-live`, runs `pnpm test`, runs `everyapp deploy`, then gives the new version a deployment message ending `| open-crm@<sha> crm-live`. The live build used CLI 0.3.0 and bundles `@every-app/sdk@0.3.0-rc.14`, as pinned in this branch's lockfile.
- Rollback points: Cloudflare version `8816d591` (this branch), then `a71efa61` (2026-11-08, "everyapp 0.3.0-rc.14 crm").

### How the match was established (29 Nov 2026, Okabe, audit finding CRM-1)
The live upload (`GET .../workers/scripts/every-hamzashaikh-crm/content/v2`) includes source maps. Their `sourcesContent` gives 310 original `src/` files. After normalising CRLF to LF (the live build ran on a Windows checkout), every one of the 310 matched `9cecd93` byte for byte. No other commit on any branch has the same `src/` tree. For comparison, `7e75899` differs in 1 file, upstream `c917e6f` and `0b8243b` lack the 3 agent-context files, fork branches `fix/d1-like-pattern-limit` and `okabe/lossless-import` differ in 12 to 14 files, upstream `85b8708` differs in 80, and `main` (`23f71f5`) differs in 119.
