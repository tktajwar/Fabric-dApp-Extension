'use strict';

const { Contract } = require('fabric-contract-api');
const { KeyEndorsementPolicy } = require('fabric-shim');

const SELLER = 'Org1MSP';
const BUYER = 'Org2MSP';
const CATEGORIES = ['Machinery', 'Electronics', 'RawMaterial'];

function requireTrade(condition, message) {
    if (!condition) throw new Error('Trade: ' + message);
}

function assetKey(id) {
    requireTrade(/^[A-Z0-9][A-Z0-9-]{0,31}$/.test(id), 'Use an asset ID of 1–32 uppercase letters, digits or hyphens.');
    return 'asset:' + id;
}

async function readAsset(ctx, id) {
    const bytes = await ctx.stub.getState(assetKey(id));
    requireTrade(bytes.length, 'Asset does not exist.');
    return JSON.parse(bytes.toString());
}

function requireOpenListing(asset) {
    requireTrade(asset.status === 'LISTED', 'This listing is not open for trading.');
}

function privateCollection(ctx) {
    const org = ctx.clientIdentity.getMSPID();
    requireTrade(org === SELLER || org === BUYER, 'Unknown trading organization.');
    requireTrade(org === ctx.stub.getMspID(), 'Use a peer in your own organization for private terms.');
    return '_implicit_org_' + org;
}

class AssetTrading extends Contract {
    async CreateAsset(ctx, id, description, category) {
        requireTrade(ctx.clientIdentity.getMSPID() === SELLER, 'Only Org1 can list assets.');
        requireTrade(CATEGORIES.includes(category), 'Choose a valid category.');
        const key = assetKey(id);
        requireTrade(description.trim().length > 0 && description.length <= 100, 'Enter a description of 1–100 characters.');
        requireTrade(!(await ctx.stub.getState(key)).length, 'Asset ID already exists.');
        const asset = {
            id, description: description.trim(), owner: SELLER,
            status: 'LISTED', category, cancelReason: ''
        };
        await ctx.stub.putState(key, Buffer.from(JSON.stringify(asset)));

        // Org1 alone endorses later changes to this asset, so the seller can cancel an unsold listing.
        const policy = new KeyEndorsementPolicy();
        policy.addOrgs('PEER', SELLER);
        await ctx.stub.setStateValidationParameter(key, policy.getPolicy());
    }

    async CancelListing(ctx, id, cancelReason) {
        requireTrade(ctx.clientIdentity.getMSPID() === SELLER, 'Only Org1 can cancel a listing.');
        const asset = await readAsset(ctx, id);
        requireTrade(asset.status === 'LISTED', 'Only unsold listings can be cancelled.');
        const reason = typeof cancelReason === 'string' ? cancelReason.trim() : '';
        requireTrade(reason.length >= 1 && reason.length <= 100, 'Enter a cancel reason of 1–100 characters.');
        asset.status = 'CANCELLED';
        asset.cancelReason = reason;
        asset.transactionId = ctx.stub.getTxID();
        await ctx.stub.putState(assetKey(id), Buffer.from(JSON.stringify(asset)));
    }

    async ListAssets(ctx) {
        const assets = [];
        for await (const entry of ctx.stub.getStateByRange('asset:', 'asset;')) {
            assets.push(JSON.parse(entry.value.toString()));
        }
        return JSON.stringify(assets);
    }

    async ReadAsset(ctx, id) {
        return JSON.stringify(await readAsset(ctx, id));
    }

    async ReadOwner(ctx, id) {
        const asset = await readAsset(ctx, id);
        return JSON.stringify({ id: asset.id, owner: asset.owner });
    }

    async RecordTerms(ctx, id) {
        const collection = privateCollection(ctx);
        const asset = await readAsset(ctx, id);
        requireOpenListing(asset);

        const input = ctx.stub.getTransient().get('terms');
        requireTrade(input && input.length <= 256, 'Private terms are required.');
        const { price, code } = JSON.parse(input.toString());
        requireTrade(Number.isSafeInteger(price) && price > 0, 'Enter a positive whole-number price.');
        requireTrade(typeof code === 'string' && /^[a-f0-9]{32}$/.test(code), 'Enter the 32-character trade code.');
        const terms = Buffer.from(JSON.stringify({ id, price, code }));
        await ctx.stub.putPrivateData(collection, id, terms);
    }

    async ReadMyTerms(ctx, id) {
        await readAsset(ctx, id);
        const terms = await ctx.stub.getPrivateData(privateCollection(ctx), id);
        return terms.length ? terms.toString() : 'null';
    }

    async SettleTrade(ctx, id) {
        const asset = await readAsset(ctx, id);
        requireOpenListing(asset);
        requireTrade(ctx.clientIdentity.getMSPID() === asset.owner, 'Only the current owner can settle.');
        const ask = await ctx.stub.getPrivateDataHash('_implicit_org_' + SELLER, id);
        const bid = await ctx.stub.getPrivateDataHash('_implicit_org_' + BUYER, id);
        requireTrade(ask && ask.length && bid && bid.length, 'Both organizations must record terms.');
        requireTrade(Buffer.from(ask).equals(Buffer.from(bid)), 'Price or trade code differs. Ownership is unchanged.');
        asset.owner = BUYER;
        asset.status = 'SETTLED';
        asset.transactionId = ctx.stub.getTxID();
        await ctx.stub.putState(assetKey(id), Buffer.from(JSON.stringify(asset)));
    }
}

module.exports = AssetTrading;
