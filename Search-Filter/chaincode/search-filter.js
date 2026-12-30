'use strict';

/**
 * Public-asset search helper for Hyperledger Fabric.
 *
 * Add QueryAssets(ctx, assetId, category, status) to the existing contract:
 *
 *   const { queryAssets } = require('./search-filter');
 *   async QueryAssets(ctx, assetId = '', category = '', status = '') {
 *     return queryAssets(ctx, { assetId, category, status });
 *   }
 *
 * Assumption: primary asset records are JSON values under simple world-state
 * keys. Composite-key entries are skipped. Verify this against trading.js.
 */
const ALLOWED_STATUSES = new Set(['LISTED', 'CANCELLED', 'SETTLED']);

function cleanText(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function firstDefined(object, names) {
  for (const name of names) {
    if (object[name] !== undefined && object[name] !== null) return object[name];
  }
  return undefined;
}

function normalizeStatus(value) {
  return cleanText(value).toUpperCase();
}

function validateFilters(filters) {
  const assetId = cleanText(filters.assetId);
  const category = cleanText(filters.category);
  const status = normalizeStatus(filters.status);

  for (const [name, value] of Object.entries({ assetId, category, status })) {
    if (value.length > 128) {
      throw new Error(`${name} must be 128 characters or fewer.`);
    }
  }
  if (status && !ALLOWED_STATUSES.has(status)) {
    throw new Error('Status must be LISTED, CANCELLED, or SETTLED.');
  }
  return { assetId, category, status };
}

function equalsIgnoreCase(actual, requested) {
  if (!requested) return true;
  return cleanText(actual).toLocaleLowerCase() === requested.toLocaleLowerCase();
}

/**
 * Return only fields required for the shared public asset catalogue.
 * An allowlist is safer than removing a few known private-field names.
 */
function toPublicAsset(asset, ledgerKey) {
  const assetId = firstDefined(asset, ['assetId', 'assetID', 'id', 'ID']) ?? ledgerKey;
  const category = firstDefined(asset, ['category', 'assetCategory']);
  const owner = firstDefined(asset, ['owner', 'currentOwner']);

  const result = {
    assetId: cleanText(assetId),
    description: cleanText(firstDefined(asset, ['description'])),
    owner: cleanText(owner),
    status: cleanText(firstDefined(asset, ['status'])),
    category: cleanText(category)
  };

  const cancelReason = firstDefined(asset, ['cancelReason']);
  if (cancelReason !== undefined) result.cancelReason = cleanText(cancelReason);

  return result;
}

async function queryAssets(ctx, filters = {}) {
  if (!ctx || !ctx.stub || typeof ctx.stub.getStateByRange !== 'function') {
    throw new Error('Invalid Fabric transaction context: ctx.stub is unavailable.');
  }

  const normalized = validateFilters(filters);
  const iterator = await ctx.stub.getStateByRange('', '');
  const results = [];

  try {
    while (true) {
      const item = await iterator.next();
      if (item.done) break;

      const key = item.value && item.value.key;
      if (!key || key.includes('\u0000')) continue;

      const raw = item.value.value;
      if (!raw || raw.length === 0) continue;

      let asset;
      try {
        asset = JSON.parse(raw.toString('utf8'));
      } catch (_) {
        continue;
      }
      if (!asset || typeof asset !== 'object' || Array.isArray(asset)) continue;

      const recordId = firstDefined(asset, ['assetId', 'assetID', 'id', 'ID']) ?? key;
      const recordCategory = firstDefined(asset, ['category', 'assetCategory']);
      const recordStatus = firstDefined(asset, ['status']);

      if (!equalsIgnoreCase(recordId, normalized.assetId)) continue;
      if (!equalsIgnoreCase(recordCategory, normalized.category)) continue;
      if (!equalsIgnoreCase(normalizeStatus(recordStatus), normalized.status)) continue;

      results.push(toPublicAsset(asset, key));
    }
  } finally {
    if (iterator && typeof iterator.close === 'function') {
      await iterator.close();
    }
  }

  return JSON.stringify(results);
}

module.exports = { queryAssets, toPublicAsset, validateFilters };
