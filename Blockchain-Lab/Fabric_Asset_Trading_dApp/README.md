# Search / Filter contribution — Hyperledger Fabric Asset Trading dApp

This package implements the Search / Filter feature as an isolated contribution.
It is intentionally kept separate from listing, cancellation, and audit-history
logic so the other members' work can be merged independently.

## Features

- Exact Asset ID lookup.
- Exact Category filter.
- Exact Status filter (`LISTED`, `CANCELLED`, `SETTLED`).
- Multiple filters can be combined.
- Case-insensitive filter value matching.
- Public search results omit common private price/trade-code fields.
- REST endpoint: `GET /api/assets?assetId=...&category=...&status=...`.
- Frontend widget can be mounted on each Org1, Org2, and Org3 desk.

## Important integration assumptions

The original application source code was not present in the supplied local
project folder. Consequently, this package is an independently testable
feature module, not a verified drop-in replacement for an unseen application.

The implementation assumes:
1. Asset records are JSON values stored directly in the Fabric world state.
2. Each asset has an ID field named `assetId`, `assetID`, `id`, or `ID`, or
   its world-state key is the asset ID.
3. Asset category is stored in `category` or `assetCategory`.
4. Asset lifecycle state is stored in `status`.
5. The existing chaincode can expose a transaction named `QueryAssets`.
6. The backend can supply an already-connected Fabric contract object.

If the existing chaincode uses different field names or stores asset records
under composite keys, adapt the helper to that schema before merging.

## 1. Add the chaincode transaction

Copy `chaincode/search-filter.js` into the existing chaincode directory.

In the existing contract class in `trading.js`, import the helper:

```js
const { queryAssets } = require('./search-filter');
```

Add this transaction method to the existing contract class:

```js
async QueryAssets(ctx, assetId = '', category = '', status = '') {
  return queryAssets(ctx, { assetId, category, status });
}
```

Do not replace the existing contract class or other transaction methods.

## 2. Mount the REST API

Install Express if the existing backend does not already use it:

```bash
npm install express
```

Copy `server/search-filter-router.js` into the existing server directory.

In the existing backend entry point, import and mount the router. The exact
location depends on the existing gateway implementation:

```js
const { createSearchFilterRouter } = require('./search-filter-router');

app.use('/api', createSearchFilterRouter({
  getContract: async () => {
    // Return the existing connected Fabric contract here.
    // For example: return gatewayContract;
  }
}));
```

The `getContract` callback must return the connected contract instance;
do not create a new Fabric identity or gateway for every request if the
application already manages a shared connection.

## 3. Add the frontend widget to each desk

Copy `public/search-filter.js` and `public/search-filter.css` into the existing
public directory.

Add these elements to each organization's existing desk page:

```html
<link rel="stylesheet" href="/search-filter.css">
<div id="asset-search-filter"></div>
<script src="/search-filter.js"></script>
<script>
  AssetSearchFilter.mount(document.getElementById('asset-search-filter'));
</script>
```

Use the same API endpoint for Org1, Org2, and Org3. The endpoint performs a
read-only ledger evaluation; normal Fabric channel access controls still apply.

## API response

Successful response:

```json
{
  "success": true,
  "count": 1,
  "filters": {
    "assetId": "",
    "category": "Electronics",
    "status": "LISTED"
  },
  "assets": [
    {
      "assetId": "ASSET-001",
      "category": "Electronics",
      "status": "LISTED",
      "owner": "Org1MSP"
    }
  ]
}
```

## Tests

Run:

```bash
npm test
npm run check
```

The tests cover the chaincode query helper using a mock ledger iterator.
They do not prove live Fabric deployment or end-to-end connectivity.

## Security note

Search is a read-only operation. It must not return private prices, trade
codes, or private trade terms. The sanitizer removes common private field
names, but the final integration should use an explicit public-field allowlist
if the asset schema contains additional sensitive fields.

## Integration checklist

- [ ] Confirm actual asset ID/category/status field names.
- [ ] Confirm asset records are stored under simple world-state keys.
- [ ] Add `QueryAssets` to the existing contract class.
- [ ] Mount the router using the existing Fabric Gateway connection.
- [ ] Mount the widget on Org1, Org2, and Org3 pages.
- [ ] Run unit tests and syntax checks.
- [ ] Test against a running Fabric channel.
- [ ] Merge with the other members' chaincode changes and resolve any overlap.
