# Evechain Entity Studio

Production-grade Web4 console for connecting to Evechain networks (`SANDBOX`, `BETA`, `LIVE`), managing Ed25519 signing identities, submitting real signed `CreateEntity` transactions, reconstructing public Entity directories from verified ledger events, and operating the Evechain Bots resident Agent runtime.

## Architecture

- **Official SDK Integration (`@evechain/bots-sdk@0.0.2`)**:
  - Uses `EvechainClient`, `createEd25519Keypair`, `signerFromPrivateHex`, `buildEntityBotMetadata`, `canonicalJsonBytes`, `blake3Hex`, and `SUPPORTED_PROTOCOL_VERSION` (`vector-network/2.0.0`).
  - Wrapped by `EvechainStudioClient` (`src/lib/evechain/client.ts`) for workspace-parity operations (`registerAgent`, `enrollAgentKey`, `grantCapability`, `assignAgent`, `ledgerEventsPage`, `allLedgerEvents`, `readEntity`, `readPerson`).
- **Browser-Safe Bots Runtime (`src/lib/bots/`)**:
  - `ResidentAgentEngine`, `createAgent`, `agentStep`, `addGoal`, `learnFromFeedback`, `reflectOnHistory`, `advanceLifecycle`, `scoreAttention`, `evaluateProposal`, `actionProposalHash`.
  - `OpenAICompatibleProvider`, `buildAgentMessages`, `actionPlanInstruction`, `parseActionPlan`, `planWithModel`.
  - `DeviceToolHost` with browser-appropriate tools (`notes.draft`, `clipboard.write_text`, `network.external.stage_url`, `notifications.notify`, `evechain.read_summary`).
- **Encrypted Browser Vault (`src/lib/storage/indexeddb-vault.ts`)**:
  - Implements `JsonVault` using IndexedDB + Web Crypto `PBKDF2-SHA256` (310,000 iterations) + `AES-256-GCM`.
  - Never stores plaintext private keys in `localStorage`. Fails closed without overwriting an existing vault when locked or given an incorrect passphrase.
  - Note: Browser storage protects data at rest, while an unlocked browser tab holds decrypted session state in memory and does not provide hardware-backed isolation like iOS Keychain or Android Keystore.
- **SSRF-Protected Express Relay (`server.ts`)**:
  - Exposes `GET /api/config` (non-secret env defaults only), `POST /api/evechain/relay` (route-allowlisted relay for already-signed Evechain requests), and `POST /api/model/chat` (consent-enforced OpenAI-compatible relay).
  - Rejects any payload containing private signing key fields.

## Configuration

Copy `.env.example` to `.env` and populate your real endpoints (never invent production URLs or place private keys in env files):

```sh
EVECHAIN_SANDBOX_API_URL=
EVECHAIN_SANDBOX_NETWORK_ID=
EVECHAIN_BETA_API_URL=
EVECHAIN_BETA_NETWORK_ID=
EVECHAIN_LIVE_API_URL=
EVECHAIN_LIVE_NETWORK_ID=
BOT_MODEL_PROVIDER=openai-compatible
BOT_MODEL_ID=
BOT_MODEL_BASE_URL=
BOT_MODEL_REMOTE_INFERENCE=false
BOT_MODEL_API_KEY=
```

### Evechain API CORS Configuration

If you disable the built-in Studio CORS relay (`useRelay: false`) so the browser calls your Evechain Core node directly, configure your Evechain API gateway to allow your Studio origin with `GET` and `POST` methods and `Content-Type: application/json`.

## Development, Testing, and Build

```sh
npm install
npm run test
npm run lint
npm run build
npm run dev
```

In production, build the frontend with `npm run build` and run `NODE_ENV=production npm start` (`node server.ts` on Node 22+ or `tsx server.ts`).
