# Transaction Enrichment

Categorizes bank transactions and says why. Upload a ledger as CSV, add your own Anthropic API key,
and download the same rows with a counterparty, category, confidence and reason.

| Layer | What it does | How |
|---|---|---|
| 1. Keyword rules | Applies 560 keyword rules across 25 categories | Rules |
| 2. Repayment patterns | Finds advance repayments by rhythm: same payee, same amount, daily or weekly. Credits from that payee become loan inflows | Rules |
| 3. Revenue detection | Decides whether repeat credits are sales, from amount variation, money flowing back, and outliers | Rules |
| 4. Agent review | Checks income the rules are unsure about. A specialist reviews the tag, a second one cross-examines a rejection, and an adjudicator settles disagreements | Claude with web search |

Before layer 2, a small model names the counterparty in each description. Rows that already have one
in the file skip that step.

Layer 4 changes a tag only when its score is 60 or more out of 100. It reviews loan inflows, anything
with a repayment pattern, and the largest groups; small groups are left alone to save cost.

The start page draws a made-up ledger with the results of layers 1 to 3, so visitors can look around without
a key. That example is built once at deploy time.

## API

Every request needs the header `x-anthropic-key`. Nothing is stored, so each call carries its own data.

| Endpoint | Body | Returns |
|---|---|---|
| `POST /api/counterparties` | `{items: [{id, description}]}`, up to 50 | Counterparty and channel per id |
| `POST /api/tag` | `{transactions: [...]}`, up to 15,000 | Tags from layers 1 to 3, and the groups for layer 4 |
| `POST /api/verify` | `{group, model?}` | The agents' verdict for one group |

```bash
curl -X POST "$URL/api/tag" -H "x-anthropic-key: $KEY" -H "Content-Type: application/json" -d '{
  "transactions": [{"id": "1", "date": "2026-07-01", "description": "TOAST DEP 2001",
    "amount": 1481.82, "direction": "CREDIT", "counterparty": "Toast"}]}'
```

For `/api/verify`, send `display`, `currentTag`, `sample` and `evidence` from a returned group, plus
`count`, the number of its `transactionIds`.

## Run locally

```bash
npm install
npm run dev
```

To try it without an API key, run `node tests/fake-anthropic.mjs`, start the app with
`ANTHROPIC_TEST_URL=http://127.0.0.1:4010 npm run dev`, and use the key `sk-ant-good`.

`npm run check` runs the type check, tests and build.

## Deploy to Vercel

Import the repository and deploy. There are no environment variables to set. Each function runs for
up to 300 seconds. Vercel's free plan is for personal, non-commercial use.

## Privacy

- API keys and transactions are used for the request and never stored or logged.
- Descriptions, and the evidence for reviewed groups, are sent to Anthropic. Layer 4 also searches the web.
- The rules and prompts stay on the server.
- Never commit real ledgers. `npm run check:release`, also run before every push, fails on data files,
  secrets, and any term in your local `.release-denylist`.

## Changing the rules

Edit `src/data/rules.json`. When several rules match a row, the category with the lowest `priority` in
`src/data/categories.json` wins.
