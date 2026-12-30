'use strict';

/**
 * Search/filter helper for a Hyperledger Fabric chaincode.
 *
 * Integration:
 *   const { queryAssets } = require('./search-filter');
 *   async QueryAssets(ctx, assetId = '', category = '', status = '') {
 *     return queryAssets(ctx, { assetId, category, status });
 *   }
 *
 * Returns a JSON string because this is convenient for existing Fabric
 * chaincodes that already return JSON strings from transaction functions.
 */
const PRIVATE_FIELD = /^(price|askingprice|reserveprice|saleprice|finalprice|tradecode|privateprice|privateterms|terms|secret|salt|nonce|transientdata|buyerprivate|sellerprivate|privatepayload)$/i;

function cleanText(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function field(asset, names) {
  for (const name of names) {
    if (asset[name] !== undefined && asset[name] !== null) return asset[name];
  }
  return undefined;
}

function removePrivateFields(value) {
  if (Array.isArray(value)) return value.map(removePrivateFields);
  if (!value || typeof value !== 'object') return value;

  const safe = {};
  for (const [key, child] of Object.entries(value)) {
    if (PRIVATE_FIELD.test(key.replace(/[_\-\s]/g, ''))) continue;
    safe[key] = removePrivateFields(child);
  }
  return safe;
}

function matches(actual, requested) {
  if (!requested) return true;
  return cleanText(actual).toLocaleLowerCase() === requested.toLocaleLowerCase();
}

/**
 * @param {object} ctx Fabric transaction context (ctx.stub is required)
 * @param {{assetId?: string, category?: string, status?: string}} filters
 * @returns {Promise<string>} JSON array of matching public asset records
 */
async function queryAssets(ctx, filters = {}) {
  if (!ctx || !ctx.stub || typeof ctx.stub.getStateByRange !== 'function') {
    throw new Error('Invalid Fabric transaction context: ctx.stub is unavailable.');
  }

  const assetId = cleanText(filters.assetId);
  const category = cleanText(filters.category);
  const status = cleanText(filters.status);

  const iterator = await ctx.stub.getStateByRange('', '');
  const results = [];

  try {
    while (true) {
      const item = await iterator.next();
      if (item.done) break;

      const key = item.value && item.value.key;
      // Composite-key records are internal indexes, not primary asset records.
      if (!key || key.includes('\u0000')) continue;

      const raw = item.value.value;
      if (!raw || raw.length === 0) continue;

      let asset;
      try {
        asset = JSON.parse(raw.toString('utf8'));
      } catch (_) {
        // Ignore non-JSON ledger values rather than failing the entire query.
        continue;
      }
      if (!asset || typeof asset !== 'object' || Array.isArray(asset)) continue;

      const recordId = field(asset, ['assetId', 'assetID', 'id', 'ID']) ?? key;
      const recordCategory = field(asset, ['category', 'assetCategory']);
      const recordStatus = field(asset, ['status']);

      if (assetId && cleanText(recordId).toLocaleLowerCase() !== assetId.toLocaleLowerCase()) continue;
      if (!matches(recordCategory, category)) continue;
      if (!matches(recordStatus, status)) continue;

      const publicAsset = removePrivateFields({ ...asset });
      // Ensure every returned record has a usable identifier even if it was
      // stored only as the ledger key.
      if (!field(publicAsset, ['assetId', 'assetID', 'id', 'ID'])) {
        publicAsset.assetId = key;
      }
      results.push(publicAsset);
    }
  } finally {
    if (iterator && typeof iterator.close === 'function') {
      await iterator.close();
    }
  }

  return JSON.stringify(results);
}

module.exports = { queryAssets, removePrivateFields };
