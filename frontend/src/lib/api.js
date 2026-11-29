const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000').replace(
  /\/+$/,
  ''
);

async function request(path, options = {}) {
  const response = await fetch(`${BACKEND_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

export function getBackendUrl() {
  return BACKEND_URL;
}

export function personalizePitch(payload) {
  return request('/api/personalize', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logProspectReply(payload) {
  return request('/api/log-reply', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function subscribeDevicePush(payload) {
  return request('/api/subscribe', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchFollowups() {
  return request('/api/followups', {
    method: 'GET',
  });
}

export function checkBackendHealth() {
  return request('/health', {
    method: 'GET',
  });
}
