'use strict';

/**
 * Standalone Shared Ledger search widget.
 *
 * Mount on each desk:
 *   AssetSearchFilter.mount(document.getElementById('asset-search-filter'));
 */
(function (global) {
  const STATUSES = ['LISTED', 'CANCELLED', 'SETTLED'];

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function mount(root, options = {}) {
    if (!root) throw new Error('Search / Filter root element was not found.');

    const endpoint = options.endpoint || '/api/assets';
    root.innerHTML = `
      <section class="asset-search-panel" aria-labelledby="asset-search-title">
        <h2 id="asset-search-title">Search &amp; Filter Assets</h2>
        <form class="asset-search-form">
          <label>Asset ID
            <input name="assetId" type="search" maxlength="128"
              placeholder="Enter an exact asset ID" autocomplete="off">
          </label>
          <label>Category
            <input name="category" type="text" maxlength="128"
              placeholder="e.g. Electronics">
          </label>
          <label>Status
            <select name="status">
              <option value="">All statuses</option>
              ${STATUSES.map((status) => `<option value="${status}">${status}</option>`).join('')}
            </select>
          </label>
          <div class="asset-search-actions">
            <button type="submit">Search ledger</button>
            <button type="reset" class="secondary">Clear</button>
          </div>
        </form>
        <p class="asset-search-message" role="status" aria-live="polite"></p>
        <div class="asset-search-table-wrap">
          <table class="asset-search-table">
            <thead><tr><th>Asset ID</th><th>Description</th><th>Category</th><th>Status</th><th>Owner</th></tr></thead>
            <tbody><tr><td colspan="5">Enter a filter and select Search ledger.</td></tr></tbody>
          </table>
        </div>
      </section>`;

    const form = root.querySelector('form');
    const message = root.querySelector('.asset-search-message');
    const tbody = root.querySelector('tbody');
    let activeRequest = 0;

    function render(assets) {
      if (!assets.length) {
        tbody.innerHTML = '<tr><td colspan="5">No matching assets found.</td></tr>';
        return;
      }
      tbody.innerHTML = assets.map((asset) => `
        <tr>
          <td>${escapeHtml(asset.assetId ?? asset.assetID ?? asset.id ?? asset.ID ?? '—')}</td>
          <td>${escapeHtml(asset.description ?? '—')}</td>
          <td>${escapeHtml(asset.category ?? asset.assetCategory ?? '—')}</td>
          <td>${escapeHtml(asset.status ?? '—')}</td>
          <td>${escapeHtml(asset.owner ?? asset.currentOwner ?? '—')}</td>
        </tr>`).join('');
    }

    async function search() {
      const requestId = ++activeRequest;
      const values = new FormData(form);
      const params = new URLSearchParams();

      for (const name of ['assetId', 'category', 'status']) {
        const value = String(values.get(name) || '').trim();
        if (value) params.set(name, value);
      }

      message.textContent = 'Searching the shared ledger…';
      tbody.innerHTML = '<tr><td colspan="5">Loading…</td></tr>';

      try {
        const response = await fetch(`${endpoint}?${params.toString()}`, {
          headers: { Accept: 'application/json' }
        });
        const payload = await response.json();

        // Ignore an older response if the user submitted a newer search.
        if (requestId !== activeRequest) return;
        if (!response.ok || payload.success !== true) {
          throw new Error(payload.error || `Request failed (${response.status}).`);
        }
        render(payload.assets || []);
        message.textContent = `${payload.count ?? (payload.assets || []).length} matching asset(s) found.`;
      } catch (error) {
        if (requestId !== activeRequest) return;
        tbody.innerHTML = '<tr><td colspan="5">Search failed. Please try again.</td></tr>';
        message.textContent = error.message || 'Unable to search assets.';
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      search();
    });
    form.addEventListener('reset', () => {
      activeRequest += 1;
      message.textContent = '';
      tbody.innerHTML = '<tr><td colspan="5">Enter a filter and select Search ledger.</td></tr>';
    });

    return { search };
  }

  global.AssetSearchFilter = { mount };
})(window);
