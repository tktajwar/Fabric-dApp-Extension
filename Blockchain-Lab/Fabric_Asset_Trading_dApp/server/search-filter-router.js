'use strict';

const express = require('express');

/**
 * Creates the Search / Filter API router.
 *
 * @param {object} options
 * @param {() => Promise<object>|object} options.getContract
 *   Returns the connected Fabric contract (the object supporting
 *   evaluateTransaction).
 */
function createSearchFilterRouter({ getContract }) {
  if (typeof getContract !== 'function') {
    throw new TypeError('createSearchFilterRouter requires a getContract function.');
  }

  const router = express.Router();

  router.get('/assets', async (req, res) => {
    const assetId = String(req.query.assetId || '').trim();
    const category = String(req.query.category || '').trim();
    const status = String(req.query.status || '').trim();

    for (const [name, value] of Object.entries({ assetId, category, status })) {
      if (value.length > 128) {
        return res.status(400).json({
          success: false,
          error: `${name} must be 128 characters or fewer.`
        });
      }
    }

    try {
      const contract = await getContract();
      if (!contract || typeof contract.evaluateTransaction !== 'function') {
        throw new Error('Fabric contract is not available.');
      }

      const response = await contract.evaluateTransaction(
        'QueryAssets',
        assetId,
        category,
        status
      );

      const text = Buffer.isBuffer(response) ? response.toString('utf8') : String(response || '[]');
      const assets = text ? JSON.parse(text) : [];

      if (!Array.isArray(assets)) {
        throw new Error('QueryAssets returned an unexpected response.');
      }

      return res.json({
        success: true,
        count: assets.length,
        filters: { assetId, category, status },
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
