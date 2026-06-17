(function() {
    const originalFetch = window.fetch.bind(window);
    window.fetch = function(resource, init) {
        if (typeof resource === 'string' && resource.startsWith('/api')) {
            const base = window.APP_CONFIG && window.APP_CONFIG.API_BASE_URL ? window.APP_CONFIG.API_BASE_URL.replace(/\/$/, '') : '';
            resource = base + resource;
        }
        return originalFetch(resource, init);
    };
})();

const uiState = {
    sessions: [],
    endpoints: [],
    editingEndpointId: null
};

window.addEventListener('DOMContentLoaded', () => {
    loadDashboard();
    loadSessions();
    loadEndpoints();
});

function switchTab(tabName, button) {
    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    document.getElementById(`${tabName}-tab`).classList.add('active');

    document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
    if (button) {
        button.classList.add('active');
    }

    if (tabName === 'sessions') loadSessions();
    if (tabName === 'operators') {
        loadOperatorSessions();
        loadOperatorCategories();
    }
    if (tabName === 'datasets') loadDatasetSessions();
    if (tabName === 'endpoints') loadEndpoints();
}

function openModal(modalId) {
    document.getElementById(modalId).classList.add('active');
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.remove('active');
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icon = type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : 'exclamation-triangle';
    toast.innerHTML = `<i class="fas fa-${icon}"></i><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
}

async function loadDashboard() {
    try {
        const [sessionsRes, endpointsRes] = await Promise.all([
            fetch('/api/sessions'),
            fetch('/api/endpoints')
        ]);
        const sessionsData = await sessionsRes.json();
        const endpointsData = await endpointsRes.json();
        uiState.sessions = sessionsData.sessions || [];
        uiState.endpoints = endpointsData.endpoints || [];
        document.getElementById('total-sessions').textContent = uiState.sessions.length;
        document.getElementById('active-sessions').textContent = uiState.sessions.filter(s => s.is_active).length;
        document.getElementById('api-endpoints').textContent = uiState.endpoints.length;
    } catch (error) {
        showToast('Failed to load dashboard', 'error');
        console.error(error);
    }
}

async function loadSessions() {
    try {
        const response = await fetch('/api/sessions');
        const data = await response.json();
        uiState.sessions = data.sessions || [];
        const container = document.getElementById('sessions-list');
        container.innerHTML = '';

        if (!uiState.sessions.length) {
            container.innerHTML = '<div class="card">No sessions found. Add one to get started.</div>';
            return;
        }

        uiState.sessions.forEach(session => {
            const card = document.createElement('div');
            card.className = `session-card ${session.is_active ? 'active' : 'expired'}`;
            const lastUsed = session.last_used ? new Date(session.last_used).toLocaleString() : 'N/A';
            const created = session.created_at ? new Date(session.created_at).toLocaleDateString() : 'N/A';
            card.innerHTML = `
                <div class="session-header">
                    <div class="session-name">${session.name}</div>
                    <span class="status-badge status-${session.is_active ? 'active' : 'expired'}">
                        <i class="fas fa-circle"></i>
                        ${session.is_active ? 'Active' : 'Inactive'}
                    </span>
                </div>
                <div class="session-info">
                    <div class="session-info-item"><i class="fas fa-clock"></i><span>Last used: ${lastUsed}</span></div>
                    <div class="session-info-item"><i class="fas fa-calendar"></i><span>Created: ${created}</span></div>
                    ${session.rate_limit_remaining !== null ? `
                        <div class="session-info-item"><i class="fas fa-tachometer-alt"></i><span>Rate limit: ${session.rate_limit_remaining}</span></div>
                    ` : ''}
                </div>
                <div class="session-actions">
                    <button class="btn btn-sm btn-primary" onclick="validateSession(${session.id})"><i class="fas fa-check"></i> Validate</button>
                    <button class="btn btn-sm btn-secondary" onclick="viewSessionStats(${session.id})"><i class="fas fa-chart-bar"></i> Stats</button>
                    <button class="btn btn-sm btn-danger" onclick="deleteSession(${session.id})"><i class="fas fa-trash"></i> Delete</button>
                </div>
            `;
            container.appendChild(card);
        });
    } catch (error) {
        showToast('Failed to load sessions', 'error');
        console.error(error);
    }
}

async function addSession() {
    const name = document.getElementById('session-name').value.trim();
    const token = document.getElementById('session-token').value.trim();
    if (!name || !token) {
        showToast('Please fill in session name and token', 'error');
        return;
    }
    try {
        const response = await fetch('/api/sessions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, token })
        });
        const data = await response.json();
        if (data.success) {
            showToast('Session added successfully');
            closeModal('sessionModal');
            document.getElementById('session-name').value = '';
            document.getElementById('session-token').value = '';
            await loadSessions();
            await loadDashboard();
        } else {
            showToast(data.error || 'Failed to add session', 'error');
        }
    } catch (error) {
        showToast('Failed to add session', 'error');
        console.error(error);
    }
}

async function validateSession(sessionId) {
    showToast('Validating session...', 'warning');
    try {
        const response = await fetch(`/api/sessions/${sessionId}/validate`, { method: 'POST' });
        const data = await response.json();
        if (data.valid) {
            showToast(`Session valid — ${data.response_time.toFixed(2)}s`);
        } else {
            showToast(`Session ${data.status || 'invalid'}: ${data.error || ''}`, 'error');
        }
        await loadSessions();
        await loadDashboard();
    } catch (error) {
        showToast('Validation failed', 'error');
        console.error(error);
    }
}

async function deleteSession(sessionId) {
    if (!confirm('Are you sure you want to delete this session?')) return;
    try {
        const response = await fetch(`/api/sessions/${sessionId}`, { method: 'DELETE' });
        const data = await response.json();
        if (data.success) {
            showToast('Session deleted');
            await loadSessions();
            await loadDashboard();
        } else {
            showToast('Failed to delete session', 'error');
        }
    } catch (error) {
        showToast('Failed to delete session', 'error');
        console.error(error);
    }
}

async function viewSessionStats(sessionId) {
    try {
        const response = await fetch(`/api/sessions/${sessionId}/stats?days=7`);
        const data = await response.json();
        if (data.success) {
            const stats = data.stats;
            const lines = ['Total Requests: ' + stats.total];
            lines.push('Endpoint Usage:');
            stats.endpoints.forEach(e => lines.push(`- ${e.endpoint}: ${e.endpoint_count}`));
            alert(lines.join('\n'));
        } else {
            showToast('Failed to load stats', 'error');
        }
    } catch (error) {
        showToast('Failed to load stats', 'error');
        console.error(error);
    }
}

async function loadEndpoints() {
    try {
        const response = await fetch('/api/endpoints');
        const data = await response.json();
        uiState.endpoints = data.endpoints || [];
        const container = document.getElementById('endpoints-list');
        container.innerHTML = '';
        if (!uiState.endpoints.length) {
            container.innerHTML = '<div class="card">No API endpoints configured.</div>';
            return;
        }
        uiState.endpoints.forEach(endpoint => {
            const paths = JSON.parse(endpoint.endpoints || '{}');
            const card = document.createElement('div');
            card.className = 'card';
            card.innerHTML = `
                <div class="card-header">
                    <h3 class="card-title">${endpoint.name}</h3>
                    ${endpoint.is_default ? '<span class="status-badge status-active">Default</span>' : ''}
                </div>
                <div class="endpoint-detail">
                    <div class="text-muted mb-2">Base URL:</div>
                    <code class="endpoint-url">${endpoint.base_url}</code>
                </div>
                <div class="endpoint-detail">
                    <div class="text-muted mb-2">Endpoints:</div>
                    <div class="endpoint-paths">
                        ${Object.entries(paths).map(([key, value]) => `<div><code>${key}</code>: ${value}</div>`).join('')}
                    </div>
                </div>
                <div class="session-actions">
                    ${!endpoint.is_default ? `<button class="btn btn-sm btn-primary" onclick="setDefaultEndpoint(${endpoint.id})">Set Default</button>` : ''}
                    <button class="btn btn-sm btn-secondary" onclick="editEndpoint(${endpoint.id})">Edit</button>
                    <button class="btn btn-sm btn-danger" onclick="deleteEndpoint(${endpoint.id})">Delete</button>
                </div>
            `;
            container.appendChild(card);
        });
        document.getElementById('api-endpoints').textContent = uiState.endpoints.length;
    } catch (error) {
        showToast('Failed to load endpoints', 'error');
        console.error(error);
    }
}

function openEndpointModal() {
    uiState.editingEndpointId = null;
    document.getElementById('endpoint-modal-title').textContent = 'Configure API Endpoint';
    document.getElementById('endpoint-submit-button').textContent = 'Save Endpoint';
    document.getElementById('endpoint-name').value = '';
    document.getElementById('endpoint-base-url').value = '';
    document.getElementById('endpoint-paths').value = JSON.stringify({
        operators: '/operators',
        data_sets: '/data-sets',
        data_fields: '/data-fields',
        simulations: '/simulations',
        alphas: '/alphas'
    }, null, 4);
    document.getElementById('endpoint-default').checked = false;
    openModal('endpointModal');
}

function editEndpoint(endpointId) {
    const endpoint = uiState.endpoints.find(item => item.id === endpointId);
    if (!endpoint) return;
    uiState.editingEndpointId = endpointId;
    document.getElementById('endpoint-modal-title').textContent = 'Edit API Endpoint';
    document.getElementById('endpoint-submit-button').textContent = 'Update Endpoint';
    document.getElementById('endpoint-name').value = endpoint.name;
    document.getElementById('endpoint-base-url').value = endpoint.base_url;
    document.getElementById('endpoint-paths').value = JSON.stringify(JSON.parse(endpoint.endpoints), null, 4);
    document.getElementById('endpoint-default').checked = !!endpoint.is_default;
    openModal('endpointModal');
}

async function saveEndpoint() {
    const name = document.getElementById('endpoint-name').value.trim();
    const baseUrl = document.getElementById('endpoint-base-url').value.trim();
    const pathsValue = document.getElementById('endpoint-paths').value.trim();
    const isDefault = document.getElementById('endpoint-default').checked;
    if (!name || !baseUrl || !pathsValue) {
        showToast('Please fill all endpoint fields', 'error');
        return;
    }
    let endpoints;
    try {
        endpoints = JSON.parse(pathsValue);
    } catch (error) {
        showToast('Invalid JSON for endpoints', 'error');
        return;
    }
    const payload = { name, base_url: baseUrl, endpoints, is_default: isDefault };
    const method = uiState.editingEndpointId ? 'PUT' : 'POST';
    const url = uiState.editingEndpointId ? `/api/endpoints/${uiState.editingEndpointId}` : '/api/endpoints';
    try {
        const response = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await response.json();
        if (data.success) {
            showToast(uiState.editingEndpointId ? 'Endpoint updated' : 'Endpoint added');
            closeModal('endpointModal');
            await loadEndpoints();
        } else {
            showToast(data.error || 'Failed to save endpoint', 'error');
        }
    } catch (error) {
        showToast('Failed to save endpoint', 'error');
        console.error(error);
    }
}

async function setDefaultEndpoint(endpointId) {
    try {
        const response = await fetch(`/api/endpoints/${endpointId}/default`, { method: 'POST' });
        const data = await response.json();
        if (data.success) {
            showToast('Default endpoint updated');
            await loadEndpoints();
        } else {
            showToast('Could not update default endpoint', 'error');
        }
    } catch (error) {
        showToast('Failed to update default endpoint', 'error');
        console.error(error);
    }
}

async function deleteEndpoint(endpointId) {
    if (!confirm('Delete this endpoint?')) return;
    try {
        const response = await fetch(`/api/endpoints/${endpointId}`, { method: 'DELETE' });
        const data = await response.json();
        if (data.success) {
            showToast('Endpoint deleted');
            await loadEndpoints();
        } else {
            showToast('Cannot delete default endpoint', 'error');
        }
    } catch (error) {
        showToast('Failed to delete endpoint', 'error');
        console.error(error);
    }
}

async function loadOperatorSessions() {
    const select = document.getElementById('operator-session');
    select.innerHTML = '<option value="">Select Session</option>';
    uiState.sessions.forEach(session => {
        const option = document.createElement('option');
        option.value = session.id;
        option.textContent = session.name;
        select.appendChild(option);
    });
}

async function loadDatasetSessions() {
    const select = document.getElementById('dataset-session');
    select.innerHTML = '<option value="">Select Session</option>';
    uiState.sessions.forEach(session => {
        const option = document.createElement('option');
        option.value = session.id;
        option.textContent = session.name;
        select.appendChild(option);
    });
}

async function loadOperatorCategories() {
    const sessionId = document.getElementById('operator-session').value;
    const container = document.getElementById('categories-list');
    container.innerHTML = '<div class="text-muted">Loading categories...</div>';
    if (!sessionId) {
        container.innerHTML = '<div class="text-muted">Select a session to load categories.</div>';
        return;
    }
    try {
        const response = await fetch(`/api/operators/categories?session_id=${sessionId}`);
        const data = await response.json();
        if (data.success) {
            container.innerHTML = data.categories.map(category => `
                <label class="checkbox-group">
                    <input type="checkbox" value="${category}">
                    <span>${category}</span>
                </label>
            `).join('');
        } else {
            container.innerHTML = `<div class="text-muted">${data.error || 'Unable to load categories.'}</div>`;
        }
    } catch (error) {
        showToast('Failed to load categories', 'error');
        container.innerHTML = '<div class="text-muted">Failed to load categories.</div>';
        console.error(error);
    }
}

async function fetchOperators() {
    const sessionId = document.getElementById('operator-session').value;
    const format = document.getElementById('operator-format').value;
    if (!sessionId) {
        showToast('Please select a session', 'error');
        return;
    }
    const categories = Array.from(document.querySelectorAll('#categories-list input[type=checkbox]:checked')).map(node => node.value);
    const params = new URLSearchParams({ session_id: sessionId, format });
    categories.forEach(category => params.append('categories', category));
    try {
        showToast('Fetching operators...', 'warning');
        const response = await fetch(`/api/operators?${params.toString()}`);
        const data = await response.json();
        if (data.success) {
            document.getElementById('operators-text').textContent = data.operators;
            document.getElementById('operators-output').style.display = 'block';
            document.getElementById('total-operators').textContent = data.count;
            showToast(`Fetched ${data.count} operators`);
        } else {
            showToast(data.error || 'Failed to fetch operators', 'error');
        }
    } catch (error) {
        showToast('Failed to fetch operators', 'error');
        console.error(error);
    }
}

function copyOutput() {
    const text = document.getElementById('operators-text').textContent;
    navigator.clipboard.writeText(text).then(() => showToast('Copied to clipboard')).catch(() => showToast('Copy failed', 'error'));
}

function downloadOutput() {
    const text = document.getElementById('operators-text').textContent;
    const format = document.getElementById('operator-format').value;
    const ext = format === 'json' ? 'json' : 'txt';
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `operators.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Downloaded operators');
}

async function fetchDatasets() {
    const sessionId = document.getElementById('dataset-session').value;
    if (!sessionId) {
        showToast('Please select a session', 'error');
        return;
    }
    try {
        showToast('Fetching datasets...', 'warning');
        const response = await fetch(`/api/datasets?session_id=${sessionId}`);
        const data = await response.json();
        const container = document.getElementById('datasets-list');
        container.innerHTML = '';
        if (!data.success) {
            showToast(data.error || 'Failed to fetch datasets', 'error');
            return;
        }
        if (!data.datasets || !data.datasets.length) {
            container.innerHTML = '<div class="card">No datasets available.</div>';
            return;
        }
        data.datasets.forEach(dataset => {
            const div = document.createElement('div');
            div.className = 'card';
            div.innerHTML = `
                <h4>${dataset.name || dataset.id}</h4>
                <p class="text-muted">${dataset.description || 'No description provided.'}</p>
                <button class="btn btn-sm btn-primary mt-2" onclick="fetchDatasetFields('${dataset.id || dataset.name}')">
                    View Fields
                </button>
            `;
            container.appendChild(div);
        });
        showToast(`Loaded ${data.datasets.length} datasets`);
    } catch (error) {
        showToast('Failed to fetch datasets', 'error');
        console.error(error);
    }
}

async function fetchDatasetFields(datasetId) {
    const sessionId = document.getElementById('dataset-session').value;
    datasetId = datasetId || document.getElementById('dataset-id').value.trim();
    const delay = document.getElementById('dataset-delay').value.trim() || 1;
    const region = document.getElementById('dataset-region').value.trim();
    const universe = document.getElementById('dataset-universe').value.trim();

    if (!sessionId) {
        showToast('Please select a session', 'error');
        return;
    }
    if (!datasetId) {
        showToast('Please enter a dataset ID', 'error');
        return;
    }
    if (!region || !universe) {
        showToast('Please enter region and universe', 'error');
        return;
    }

    try {
        showToast('Fetching fields...', 'warning');
        const params = new URLSearchParams({
            session_id: sessionId,
            delay,
            instrument_type: 'EQUITY',
            region,
            universe,
            limit: 20,
            offset: 0
        });
        const response = await fetch(`/api/datasets/${encodeURIComponent(datasetId)}/fields?${params.toString()}`);
        const data = await response.json();
        if (data.success) {
            const fields = data.fields || [];
            const formatted = fields.map(field => `FIELD: ${field.id}\nDESCRIPTION: ${field.description || 'N/A'}\nTYPE: ${field.type || 'N/A'}\nCATEGORY: ${field.category?.name || field.category?.id || 'N/A'}\nSUBCATEGORY: ${field.subcategory?.name || field.subcategory?.id || 'N/A'}\nREGION: ${field.region || 'N/A'} | UNIVERSE: ${field.universe || 'N/A'} | COVERAGE: ${field.coverage || 'N/A'}\n---`).join('\n');
            document.getElementById('dataset-fields-text').textContent = formatted || 'No fields returned for this dataset configuration.';
            document.getElementById('dataset-fields-card').style.display = 'block';
            showToast(`Loaded ${data.count} fields`);
        } else {
            showToast(data.error || 'Failed to fetch fields', 'error');
            document.getElementById('dataset-fields-card').style.display = 'none';
        }
    } catch (error) {
        showToast('Failed to fetch fields', 'error');
        console.error(error);
    }
}

async function fetchDatasetDetails() {
    const sessionId = document.getElementById('dataset-session').value;
    const datasetId = document.getElementById('dataset-id').value.trim();

    if (!sessionId) {
        showToast('Please select a session', 'error');
        return;
    }
    if (!datasetId) {
        showToast('Please enter a dataset ID', 'error');
        return;
    }

    try {
        showToast('Fetching dataset details...', 'warning');
        const response = await fetch(`/api/datasets/${encodeURIComponent(datasetId)}/details?session_id=${sessionId}`);
        const data = await response.json();
        if (data.success) {
            document.getElementById('dataset-details-text').textContent = data.formatted;
            document.getElementById('dataset-details-card').style.display = 'block';
            showToast('Dataset details loaded');
        } else {
            showToast(data.error || 'Failed to fetch dataset details', 'error');
            document.getElementById('dataset-details-card').style.display = 'none';
        }
    } catch (error) {
        showToast('Failed to fetch dataset details', 'error');
        console.error(error);
    }
}

function saveSettings() {
    showToast('Settings saved');
}

window.onclick = function(event) {
    if (event.target.classList.contains('modal')) {
        event.target.classList.remove('active');
    }
};