'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { queryAssets, removePrivateFields } = require('../chaincode/search-filter');

function mockContext(records) {
  let closed = false;
  return {
    get closed() { return closed; },
    stub: {
      async getStateByRange() {
        let index = 0;
        return {
          async next() {
            if (index >= records.length) return { done: true };
            const [key, value] = records[index++];
            return { done: false, value: { key, value: Buffer.from(JSON.stringify(value)) } };
          },
          async close() { closed = true; }
        };
      }
    }
  };
}

const assets = [
  ['ASSET-001', { assetId: 'ASSET-001', category: 'Electronics', status: 'LISTED', owner: 'Org1MSP', price: 500, tradeCode: 'SECRET' }],
  ['ASSET-002', { assetId: 'ASSET-002', category: 'Machinery', status: 'SETTLED', owner: 'Org2MSP' }],
  ['ASSET-003', { assetId: 'ASSET-003', category: 'Electronics', status: 'CANCELLED', owner: 'Org1MSP' }]
];

test('returns all valid assets when no filters are supplied', async () => {
  const ctx = mockContext(assets);
  const result = JSON.parse(await queryAssets(ctx));
  assert.equal(result.length, 3);
  assert.equal(ctx.closed, true);
});

test('filters by exact asset ID', async () => {
  const result = JSON.parse(await queryAssets(mockContext(assets), { assetId: 'ASSET-002' }));
  assert.deepEqual(result.map((a) => a.assetId), ['ASSET-002']);
});

test('filters category and status together without case sensitivity', async () => {
  const result = JSON.parse(await queryAssets(mockContext(assets), {
    category: 'electronics', status: 'listed'
  }));
  assert.deepEqual(result.map((a) => a.assetId), ['ASSET-001']);
});

test('does not expose common private trade fields', async () => {
  const result = JSON.parse(await queryAssets(mockContext(assets)));
  assert.equal(result[0].price, undefined);
  assert.equal(result[0].tradeCode, undefined);
});

test('private field sanitizer removes nested private fields', () => {
  const result = removePrivateFields({ assetId: 'A1', details: { privateTerms: 'x', color: 'blue' } });
  assert.deepEqual(result, { assetId: 'A1', details: { color: 'blue' } });
});
