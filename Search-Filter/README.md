# Search / Filter contribution (revised)

This package implements the Search / Filter feature as a separate module. It is
not a complete replacement for the original Fabric dApp and has not been
verified against the group's original source tree.

## Feature coverage

- Search the shared ledger by exact Asset ID.
- Filter by category.
- Filter by lifecycle status: `LISTED`, `CANCELLED`, or `SETTLED`.
- Combine the filters.
- Return only public catalogue fields (`assetId`, `description`, `owner`,
  `status`, `category`, and optional `cancelReason`). Private prices, trade
  codes, and other unlisted properties are not returned.

## Files

- `chaincode/search-filter.js`: ledger query helper.
- `server/search-filter-router.js`: Express GET route.
- `public/search-filter.js` and `public/search-filter.css`: reusable UI widget.
- `tests/search-filter.test.js`: unit tests using a mock ledger.

## Integration into the existing project

Do not replace the existing `trading.js`, `routes.js`, `index.html`, or
`app.js` wholesale with these modules.

### 1. Chaincode

Copy `chaincode/search-filter.js` into the existing chaincode directory.
Import it from the existing `trading.js`:

```js
const { queryAssets } = require('./search-filter');
```

Add this method **inside the existing contract class**:

```js
async QueryAssets(ctx, assetId = '', category = '', status = '') {
  return queryAssets(ctx, { assetId, category, status });
}
```

Confirm that the existing asset records are JSON values stored under simple
world-state keys. This helper scans `getStateByRange('', '')` and skips
composite-key entries. If the existing application uses composite keys,
private data collections, or a different record layout, adapt the query to
that schema before deployment.

### 2. REST API

Copy `server/search-filter-router.js` into the existing server directory.
Mount it in the existing Express app, reusing the existing Fabric contract:

```js
const { createSearchFilterRouter } = require('./search-filter-router');

app.use('/api', createSearchFilterRouter({
  getContract: async () => {
    // Return the existing connected Fabric contract object here.
    // Do not create a second Gateway/identity connection.
    return existingContract;
  }
}));
```

`existingContract` above is a placeholder. Replace it with the actual contract
variable or accessor already used by the project's `server/routes.js`.

### 3. Frontend

Copy `public/search-filter.js` and `public/search-filter.css` into the existing
public directory. Add the following to each desk's existing page, or mount the
widget from the existing `app.js`:

```html
<link rel="stylesheet" href="/search-filter.css">
<div id="asset-search-filter"></div>
<script src="/search-filter.js"></script>
<script>
  AssetSearchFilter.mount(document.getElementById('asset-search-filter'));
</script>
```

Ensure this is mounted on Org1, Org2, and Org3 desks. If the application is a
single-page app with desk switching, mount it in the shared ledger area rather
than creating duplicate element IDs.

## Verify

```bash
npm install
npm test
npm run check
```

These tests validate the helper with a mock Fabric iterator. They do not prove
live network deployment, REST route mounting, UI integration, or compatibility
with the existing asset schema. Test against the group's running Fabric
network after merging.

## Important integration checks

- Verify the actual asset ID, category, owner, status, and description field
  names in the existing `trading.js`.
- Verify assets are stored under simple world-state keys.
- Add `QueryAssets` to the existing contract class.
- Mount the router using the existing Gateway contract.
- Mount the UI on all three desks.
- Merge carefully with the other members' chaincode and frontend changes.
