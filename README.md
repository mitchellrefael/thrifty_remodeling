# Thrifty — AI-Verified Pre-Loved Marketplace

An Open Agentic Web–compliant marketplace for pre-owned luxury goods. Every listing carries a
server-side VeriCheck authenticity report; every purchase is held in escrow with a 48-hour
inspection window and a $0 buyer fee. The site exposes its operations to a browser-resident
agent runtime through the Open Agentic Web MVP profile (agent manifest, HOCON network, site
actions), so a visitor's own AI assistant can search, verify, negotiate, and — with explicit,
runtime-owned confirmation — execute irreversible writes.

> **Honesty note:** all listings, wallet balances, and escrow receipts in this demo are
> simulated, in-memory data. No real payments are processed. The server-side Gemini/LLM calls
> used by the internal AI features are optional and gracefully degrade when no key is set.

## Problem

Second-hand marketplaces are drowning in fakes and trust friction. Buyers cannot verify
authenticity before paying, sellers cannot prove condition claims, and both sides meet in a
gray zone of "trust me" listings. Thrifty answers with machine-checkable trust: forensic
authenticity scoring, escrowed payments with a dispute window, and an agentic layer that lets
a visitor's assistant act *for* them inside strict, user-confirmed boundaries.

## Architecture

```
 Browser (React SPA + official assistant)                Server (Express, port 3000)
 ┌───────────────────────────────┐                    ┌──────────────────────────────┐
 │ Marketplace UI (existing)      │                    │ GET  /api/items  (catalog)   │
 │ Orders / escrow / trust views  │  same-origin REST │ GET  /api/orders (escrow)     │
 │                               │◄──────────────────►│ POST /api/escrow/lock         │
 │ Official OAW assistant         │                    │ POST /api/items (publish)     │
 │  site.js → runtime/index.js    │                    │ POST /api/orders/:id/release  │
 │  site-actions.js (10 actions)  │                    │ POST /api/mcp/vericheck (MCP) │
 │  agent-manifest.json           │                    │      vericheckEngine.ts       │
 │  thrifty.network.json (4       │                    │      agentNetwork.ts          │
 │   agents: concierge, vericheck,│                    │      peerNetwork.ts (peer     │
 │   escrow, valuation_negotiator)│                    │      origin, port 3001)       │
 │  bridge/action-bridge.html     │                    │                              │
 └───────────────────────────────┘                    └──────────────────────────────┘
        BYOK: visitor's own LLM key stays in the browser
```

Key boundaries:

- **BYOK privacy boundary.** The visitor's API key lives only in their browser (the
  self-contained runtime under `/runtime/`). Thrifty never receives, stores, or proxies a
  visitor's personal LLM key, and the internal `/api/llm` route uses only the operator's
  server-side key — the two never mix.
- **Write security.** Irreversible writes (`publish_verified_listing`,
  `lock_escrow_balance`, `release_escrow_funds`) require `X-User-Approved: runtime_confirmed`
  plus an idempotency key, are dispatched at most once, and are never auto-retried after a
  post-dispatch timeout (the outcome is reported as UNKNOWN).
- **Restricted CORS.** State-mutating APIs (`/api/items` POST, `/api/escrow/*`, `/api/orders`,
  `/api/verify-item`, `/api/llm`, `/api/negotiate-assistant`) only allow same-site origins.
  Discovery files (`/agent-manifest.json`, `/.well-known/*`, `/thrifty.network.json`,
  `/runtime/*`, `/bridge/*`, `/site-actions.js`, `/site.js`, `/api/mcp/vericheck`) are public
  with `Access-Control-Allow-Origin: *`.
- **Peer origin.** The demo peer network (`atelier_provenance`) runs on a second origin
  (`PEER_ORIGIN`, default `http://127.0.0.1:3001`), reachable through the pinned same-origin
  gateway `/api/peer-gateway` with a strict static resource allow-list.

## Open Agentic Web conformance files

| File | Purpose |
| --- | --- |
| `public/agent-manifest.json` | Brand, network, BYOK router, peer policy, linking, actions registry |
| `public/thrifty.hocon` | Source of truth for the 4-agent network (browser HOCON subset) |
| `public/thrifty.network.json` | Generated network definition consumed by the runtime |
| `public/agent-mcp.json` | Generated agent MCP descriptor |
| `public/.well-known/thrifty.json` | Linking discovery (`thrifty-link/v1`) |
| `public/.well-known/thrifty-agent.json` | Agent discovery |
| `public/bridge/action-bridge.html` | Cross-origin action bridge (shares no write actions) |
| `public/site-actions.js` | The 10 registered site actions (7 reads, 3 irreversible writes) |
| `public/site.js` | Assistant mount: greeting, confirmation dialogs, precondition checks |
| `public/runtime/` | Official unmodified OAW browser runtime |

The four agents: `thrifty_concierge` (front), `vericheck` (authenticity),
`escrow` (order/funds), `valuation_negotiator` (offers). Each lists only the `website_*`
tools it actually owns.

## Local setup

```bash
npm install
npm run build                 # vite build (TypeScript is checked via npm run lint)

# Generate/refresh the Open Agentic Web spec artifacts from thrifty.hocon:
node <path-to-agentic-web>/skills/agentify-website/scripts/build_network.mjs \
  public/thrifty.hocon --manifest public/agent-manifest.json --runtime public/runtime

npm run dev                    # dev server on http://localhost:3000
# or production:
NODE_ENV=production npm start  # serves dist/ on http://localhost:3000
```

Optional environment (`.env`, or export before starting):

- `GEMINI_API_KEY` — server-side key for the internal AI copilot features (optional;
  everything degrades gracefully without it).
- `PEER_ORIGIN` — where the `atelier_provenance` peer origin lives (default
  `http://127.0.0.1:3001`). Set this to your peer's HTTPS URL when deployed; no code change
  needed.
- `APP_URL` — public HTTPS base URL for self-referential manifests.

### Conformance check

With Node 22+ and Chrome/Chromium available:

```bash
node <path-to-agentic-web>/conformance/check_site.mjs http://localhost:3000/ --local-site
```

## License

MIT — see [LICENSE](./LICENSE).
