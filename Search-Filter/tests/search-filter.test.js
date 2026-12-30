'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { queryAssets, toPublicAsset, validateFilters } = require('../chaincode/search-filter');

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
  ['ASSET-001', { assetId: 'ASSET-001', description: 'Laptop', category: 'Electronics', status: 'LISTED', owner: 'Org1MSP', price: 500, tradeCode: 'SECRET' }],
  ['ASSET-002', { assetId: 'ASSET-002', description: 'Crane', category: 'Machinery', status: 'SETTLED', owner: 'Org2MSP' }],
  ['ASSET-003', { assetId: 'ASSET-003', description: 'Copper', category: 'Electronics', status: 'CANCELLED', owner: 'Org1MSP', cancelReason: 'Withdrawn' }]
];

test('returns public assets when no filters are supplied and closes iterator', async () => {
  const ctx = mockContext(assets);
  const result = JSON.parse(await queryAssets(ctx));
  assert.equal(result.length, 3);
  assert.equal(ctx.closed, true);
});

test('filters by exact asset ID without case sensitivity', async () => {
  const result = JSON.parse(await queryAssets(mockContext(assets), { assetId: 'asset-002' }));
  assert.deepEqual(result.map((a) => a.assetId), ['ASSET-002']);
});

test('filters category and status together without case sensitivity', async () => {
  const result = JSON.parse(await queryAssets(mockContext(assets), {
    category: 'electronics', status: 'listed'
  }));
  assert.deepEqual(result.map((a) => a.assetId), ['ASSET-001']);
});

test('returns only the public allowlisted fields', async () => {
  const result = JSON.parse(await queryAssets(mockContext(assets)));
  assert.equal(result[0].price, undefined);
  assert.equal(result[0].tradeCode, undefined);
  assert.deepEqual(Object.keys(result[0]), ['assetId', 'description', 'owner', 'status', 'category']);
});

test('includes cancellation reason as a public lifecycle field', () => {
  const result = toPublicAsset(assets[2][1], assets[2][0]);
  assert.equal(result.cancelReason, 'Withdrawn');
});

test('rejects unsupported status values', () => {
  assert.throws(() => validateFilters({ status: 'PENDING' }), /Status must be/);
});

test('rejects overlong filters', () => {
  assert.throws(() => validateFilters({ assetId: 'A'.repeat(129) }), /128 characters/);
});
