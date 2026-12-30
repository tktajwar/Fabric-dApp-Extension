'use strict';

const express = require('express');

/**
 * GET /api/assets?assetId=...&category=...&status=...
 *
 * getContract must return the application's existing connected Fabric
 * contract. Do not create a second Gateway/identity lifecycle here.
 */
function createSearchFilterRouter({ getContract }) {
  if (typeof getContract !== 'function') {
    throw new TypeError('createSearchFilterRouter requires a getContract function.');
  }

  const router = express.Router();

  router.get('/assets', async (req, res) => {
    const filters = {
      assetId: String(req.query.assetId || '').trim(),
      category: String(req.query.category || '').trim(),
      status: String(req.query.status || '').trim().toUpperCase()
    };

    for (const [name, value] of Object.entries(filters)) {
      if (value.length > 128) {
        return res.status(400).json({
          success: false,
          error: `${name} must be 128 characters or fewer.`
        });
      }
    }

    if (filters.status && !['LISTED', 'CANCELLED', 'SETTLED'].includes(filters.status)) {
      return res.status(400).json({
        success: false,
        error: 'Status must be LISTED, CANCELLED, or SETTLED.'
      });
    }

    try {
      const contract = await getContract();
      if (!contract || typeof contract.evaluateTransaction !== 'function') {
        throw new Error('Fabric contract is not available.');
      }

      const response = await contract.evaluateTransaction(
        'QueryAssets',
        filters.assetId,
        filters.category,
        filters.status
      );

      const body = Buffer.isBuffer(response)
        ? response.toString('utf8')
        : String(response || '[]');
      const assets = body ? JSON.parse(body) : [];

      if (!Array.isArray(assets)) {
        throw new Error('QueryAssets returned an unexpected response.');
      }

      return res.json({
        success: true,
        count: assets.length,
        filters,
        assets
      });
    } catch (error) {
      console.error('Search/filter request failed:', error);
      return res.status(500).json({
        success: false,
        error: 'Unable to search the ledger. Check the Fabric connection and chaincode deployment.'
      });
    }
  });

  return router;
}

module.exports = { createSearchFilterRouter };
