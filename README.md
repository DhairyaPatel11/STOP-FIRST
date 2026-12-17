# STOP-FIRST

[Launch the web app](https://stop-first-paper-lab-26.frankabode128.chatgpt.site) · [Two-page README](README.pdf) · [Source](https://github.com/DhairyaPatel11/STOP-FIRST)

Delta Exchange × Techfest IIT Bombay · Trading Bot + APIs

STOP-FIRST checks BTCUSD alerts against a trader-defined INR budget. A server reads public Delta Exchange India quotes, product details and completed candles. It returns ADMIT, AMEND or BLOCK, explains the binding constraint and checks the stop after an approved paper fill.

## Run

Use Node.js 20 or newer. No package installation, account, trading key or database is needed. The server needs outbound HTTPS access to api.india.delta.exchange.

```sh
git clone https://github.com/DhairyaPatel11/STOP-FIRST.git
cd STOP-FIRST
npm test
npm start
```

Open [localhost:3000](http://localhost:3000). Set PORT to override. For a hosted Node service, use npm start and HTTPS. Static GitHub Pages cannot run this backend.

## Try the journey

1. Load the long or short example generated from the current mark. Edit the plan, alert size, free margin or leverage. Use only synthetic account amounts.
2. Run the check. Inspect extracted levels and the risk calculation. Reduce the INR budget to block an alert, or increase quantity to test resizing.
3. Confirm the plan and approve the proposed paper size. The server fetches fresh data again. If limits changed, review again.
4. Change observed stop quantity or choose Missing, then check protection. A simulated repair requires approval. Unknown evidence requires reconciliation. Export the session log before reloading.
5. If Delta data is unavailable, approval is disabled. Check connectivity and retry. Refreshing the quote does not silently move your plan. Use a new example to reset its levels.

## Model and business case

A supervised nearest-neighbor classifier matches field labels to 63 examples using character patterns. Explicit values are parsed separately. A rolling empirical model estimates the 90th percentile of absolute five-minute close changes using 30–60 recent observations. The stress allowance is the largest of this estimate, the spread and a tick, rounded up to a tick. No direction prediction is made.

For each lot the server adds the stressed entry-to-stop move and two taker fees including an assumed 18% fee tax, at ₹85/USD. It floors size against budget, a simplified margin reserve and a 100-lot demo cap. The interface reports how many lots remain eligible and their INR notional compared with rejecting the whole alert. This is a measure of possible activity, not measured conversion or revenue.

## Boundaries and tests

The backend uses the public-data deployment option in the competition guidelines. It calls [Delta API v2](https://docs.delta.exchange/) at /tickers/BTCUSD, /products/BTCUSD and /history/candles. If the server feed is slow, a browser can also fetch the same three public endpoints and relay a fresh snapshot to the backend. The source is labelled. Browser evidence is untrusted and validated for format and freshness only. Never use this path to authorize real execution. It does not route orders, use private balances or observe a real account. Paper fills use the current ask or bid. The stop monitor compares editable paper evidence. No live loss guarantee, liquidation model, funding or execution-depth model is provided.

The 11 automated tests include 10,000 sizing comparisons and API fixtures. Run npm test without network access. To independently check the feed while the server is running, open [the market endpoint](http://localhost:3000/api/market), compare the timestamp, mark and bid/ask with Delta, then review a plan. Fixtures are confined to test.mjs. This project was built with AI assistance.
