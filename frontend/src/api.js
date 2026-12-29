const API_BASE = import.meta.env.VITE_API_URL || '';

export function getToken() {
  return localStorage.getItem('schemesetu_token') || '';
}

export function setToken(token) {
  if (token) localStorage.setItem('schemesetu_token', token);
  else localStorage.removeItem('schemesetu_token');
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.detail || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // Health
  health: () => request('/api/health'),

  // Public
  listSchemes: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v);
    });
    return request(`/api/schemes?${qs.toString()}`);
  },
  getScheme: (id, lang = 'en') => request(`/api/schemes/${encodeURIComponent(id)}?lang=${lang}`),
  getQuestions: () => request('/api/questions'),
  evaluateProfile: (profile, skippedFields = [], lang = 'en') =>
    request('/api/evaluate', {
      method: 'POST',
      body: JSON.stringify({ profile, skipped_fields: skippedFields, lang }),
    }),
  runRiskCheck: (payload) =>
    request('/api/risk-check', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitFeedback: (payload) =>
    request('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  chat: (payload) =>
    request('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Auth
  register: (payload) =>
    request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  verifyRegistration: (identifier, code) =>
    request('/api/auth/verify-registration', { method: 'POST', body: JSON.stringify({ identifier, code }) }),
  changeUnverifiedContact: (current_identifier, password, new_contact) =>
    request('/api/auth/change-unverified-contact', {
      method: 'POST',
      body: JSON.stringify({ current_identifier, password, new_contact }),
    }),
  login: (identifier, password) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password }) }),
  requestOtp: (identifier, purpose = 'login') =>
    request('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ identifier, purpose }) }),
  verifyOtp: (identifier, code) =>
    request('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ identifier, code }) }),
  resetPassword: (identifier, code, new_password) =>
    request('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ identifier, code, new_password }),
    }),
  me: () => request('/api/auth/me'),

  // User Profile & Saved Schemes
  getLoginActivity: () => request('/api/profile/login-activity'),
  updateProfile: (payload) =>
    request('/api/profile', { method: 'PUT', body: JSON.stringify(payload) }),
  deleteMyData: () => request('/api/profile/data', { method: 'DELETE' }),
  listMySchemes: (lang = 'en') => request(`/api/my-schemes?lang=${lang}`),
  saveScheme: (payload) =>
    request('/api/my-schemes', { method: 'POST', body: JSON.stringify(payload) }),
  updateSavedScheme: (schemeId, payload) =>
    request(`/api/my-schemes/${encodeURIComponent(schemeId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  removeSavedScheme: (schemeId) =>
    request(`/api/my-schemes/${encodeURIComponent(schemeId)}`, { method: 'DELETE' }),

  // CSC Assisted Mode
  listCscApplicants: () => request('/api/csc/applicants'),
  createCscApplicant: (payload) =>
    request('/api/csc/applicants', { method: 'POST', body: JSON.stringify(payload) }),
  updateCscApplicant: (id, payload) =>
    request(`/api/csc/applicants/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Admin
  adminDashboard: () => request('/api/admin/dashboard'),
  adminSchemes: () => request('/api/admin/schemes'),
  adminCreateScheme: (payload) =>
    request('/api/admin/schemes', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateScheme: (id, payload) =>
    request(`/api/admin/schemes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminPublishScheme: (id) =>
    request(`/api/admin/schemes/${encodeURIComponent(id)}/publish`, { method: 'POST' }),
  adminArchiveScheme: (id) =>
    request(`/api/admin/schemes/${encodeURIComponent(id)}/archive`, { method: 'POST' }),
  adminFeedback: () => request('/api/admin/feedback'),
  adminUpdateFeedback: (id, payload) =>
    request(`/api/admin/feedback/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  adminAuditLogs: () => request('/api/admin/audit-logs'),
  adminUsers: () => request('/api/admin/users'),
  adminUpdateUserRole: (userId, role) =>
    request(`/api/admin/users/${userId}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  adminUpdateUserStatus: (userId, is_active) =>
    request(`/api/admin/users/${userId}/status`, { method: 'PATCH', body: JSON.stringify({ is_active }) }),
  adminDeleteUser: (userId) =>
    request(`/api/admin/users/${userId}`, { method: 'DELETE' }),
};
