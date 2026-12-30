'use strict';

const byId = id => document.getElementById(id);
const terms = byId('terms-form');
let org, selectedId;
let assets = [];

async function api(path, data) {
    const options = data === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    };
    const response = await fetch('/api/' + path, options);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Request failed.');
    return result;
}

// Lock the desk while waiting for commit so a click cannot submit the trade twice.
async function action(work) {
    const desk = document.querySelector('main');
    if (desk.inert) return;
    desk.inert = true;
    const message = byId('message');
    message.className = '';
    message.textContent = 'Working…';
    try {
        message.textContent = await work() || '';
    } catch (error) {
        message.className = 'error';
        message.textContent = error.message;
    } finally {
        desk.inert = false;
    }
}

function render() {
    const body = byId('assets');
    body.replaceChildren();
    for (const item of assets) {
        const row = body.insertRow();
        const select = document.createElement('button');
        select.textContent = item.id;
        select.onclick = () => choose(item.id);
        row.insertCell().append(select);
        for (const value of [item.description, item.owner, item.status]) row.insertCell().textContent = value;
        row.classList.toggle('selected', item.id === selectedId);
    }
    byId('empty').hidden = assets.length > 0;
    const item = assets.find(asset => asset.id === selectedId);
    byId('trade').hidden = !item;
    if (!item) return;
    byId('selected-id').textContent = item.id;
    byId('selected-state').textContent = item.status;
    byId('settlement').hidden = org !== 'Org1MSP' || item.status !== 'LISTED';
    byId('cancel-button').hidden = org !== 'Org1MSP' || item.status !== 'LISTED';
    terms.hidden = item.status !== 'LISTED';
    byId('receipt').hidden = !item.transactionId;
    byId('receipt').textContent = item.transactionId ? 'Settlement transaction ' + item.transactionId : '';
    byId('history-rows').replaceChildren();
    byId('history-table').hidden = true;
    byId('history-message').textContent = 'Select View history to load the public ledger history.';
}

function choose(id) {
    if (selectedId !== id) {
        terms.reset();
        byId('terms-result').textContent = '';
    }
    selectedId = id;
    render();
}

async function refresh(preferred = selectedId) {
    const query = new URLSearchParams();
    for (const [key, id] of [['id', 'filter-id'], ['category', 'filter-category'], ['status', 'filter-status']]) {
        const value = byId(id).value.trim();
        if (value) query.set(key, value);
    }
    const suffix = query.toString() ? '?' + query : '';
    assets = await api('assets' + suffix);
    choose(assets.some(item => item.id === preferred) ? preferred : assets[0]?.id);
}

byId('refresh').onclick = () => action(async () => { await refresh(); return 'Ledger refreshed.'; });
byId('create-form').onsubmit = event => {
    event.preventDefault();
    const form = event.currentTarget;
    action(async () => {
        const data = Object.fromEntries(new FormData(form));
        await api('assets', data);
        await refresh(data.id);
        form.reset();
        byId('listing').open = false;
        return 'Asset listed. Record your asking price below.';
    });
};
byId('generate').onclick = () => { terms.elements.code.value = crypto.randomUUID().replaceAll('-', ''); };
byId('copy').onclick = () => action(async () => {
    if (!terms.elements.code.value) throw new Error('Generate or enter a trade code first.');
    await navigator.clipboard.writeText(terms.elements.code.value);
    return 'Trade code copied.';
});
terms.onsubmit = event => {
    event.preventDefault();
    action(async () => {
        const result = await api('assets/' + selectedId + '/terms', {
            price: Number(terms.elements.price.value), code: terms.elements.code.value
        });
        byId('terms-result').textContent = '';
        return result.message;
    });
};
byId('read-terms').onclick = () => action(async () => {
    const saved = await api('assets/' + selectedId + '/terms');
    byId('terms-result').textContent = saved ? 'Your terms: ৳' + saved.price + ' · ' + saved.code : 'Your organization has no terms recorded.';
});
byId('settle').onclick = () => action(async () => {
    const result = await api('assets/' + selectedId + '/settle', {});
    await refresh();
    return result.message;
});

action(async () => {
    const session = await api('session');
    org = session.org;
    const seller = org === 'Org1MSP';
    const auditor = org === 'Org3MSP';
    const desk = auditor ? 'Org3 · Auditor desk' : seller ? 'Org1 · Seller desk' : 'Org2 · Buyer desk';
    byId('identity').textContent = desk + ' · Channel ' + session.channel + ' · ' + session.peer;
    document.querySelector('.desk-grid').hidden = auditor;
    byId('other').hidden = auditor;
    byId('desk-info').textContent = auditor ? 'Inspect shared ownership, status and settlement receipts.' : seller ? 'List an asset, record an asking price and authorize its transfer.' : 'Review listed assets and record your purchase price.';
    byId('other').href = seller ? 'http://127.0.0.1:3102' : 'http://127.0.0.1:3101';
    byId('listing').hidden = !seller;
    byId('generate').hidden = !seller;
    await refresh();
    byId('listing').open = seller && !assets.length;
});

byId('apply-filter').onclick = () => action(async () => { await refresh(); return 'Filter applied.'; });
byId('clear-filter').onclick = () => {
    for (const id of ['filter-id', 'filter-category', 'filter-status']) byId(id).value = '';
    return action(async () => { await refresh(); return 'Filters cleared.'; });
};

byId('cancel-button').onclick = () => action(async () => {
    const reason = prompt('Reason for cancelling this listing (max 100 characters):')?.trim();
    if (!reason) throw new Error('A cancel reason is required.');
    if (reason.length > 100) throw new Error('Cancel reason must be 100 characters or fewer.');
    const result = await api('assets/' + selectedId + '/cancel', { cancelReason: reason });
    await refresh(selectedId);
    return result.message || 'Listing cancelled.';
});

byId('history-button').onclick = () => action(async () => {
    if (!selectedId) throw new Error('Select an asset first.');
    const history = await api('assets/' + encodeURIComponent(selectedId) + '/history');
    const rows = byId('history-rows');
    rows.replaceChildren();
    for (const event of history) {
        const row = rows.insertRow();
        for (const value of [
            event.timestamp ? new Date(event.timestamp).toLocaleString() : '—',
            event.txId || '—',
            event.owner || '—',
            event.status || '—',
            event.category || '—',
            event.cancelReason || '—'
        ]) row.insertCell().textContent = value;
    }
    byId('history-table').hidden = history.length === 0;
    byId('history-message').textContent = history.length
        ? history.length + ' public state change' + (history.length === 1 ? '' : 's') + ', oldest first. Private prices and trade codes are not included.'
        : 'No public state history was returned.';
    return 'Audit history loaded.';
});
