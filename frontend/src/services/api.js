import axios from "axios";

const BASE      = "http://localhost:8000";
const TOKEN_KEY = "ep_token";
const USER_KEY  = "ep_user";

const api = axios.create({ baseURL: BASE, timeout: 120000 });

api.interceptors.request.use(cfg => {
  const t = localStorage.getItem(TOKEN_KEY);
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

api.interceptors.response.use(
  r => r,
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      window.location.href = "/login";
    }
    return Promise.reject(err);
  }
);

export const authAPI = {
  register: d => api.post("/auth/register", d),
  login:    d => api.post("/auth/login",    d),
};

export const docsAPI = {
  list:   ()   => api.get("/documents"),
  upload: fd   => api.post("/documents", fd, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 300000,
  }),
  delete: id   => api.delete(`/documents/${id}`),
};

// Helper: fetch with auth header (for streaming)
function authFetch(url, body, signal) {
  const t = localStorage.getItem(TOKEN_KEY);
  return fetch(`${BASE}${url}`, {
    method:  "POST",
    headers: {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${t}`,
    },
    body:   JSON.stringify(body),
    signal: signal || null,
  });
}

export const qaAPI = {
  // Streaming ask
  askStream: (docId, question, signal) =>
    authFetch("/ask-stream", { document_id: docId, question }, signal),

  history:      docId => api.get(`/history/${docId}`),
  clearHistory: docId => api.delete(`/history/${docId}`),
  voice:        text  => api.post("/voice", { text }),
  stats:        ()    => api.get("/stats"),

  // Stub for suggestions — returns empty so Dashboard never crashes
  suggestions: (_docId) => Promise.resolve({ data: { suggestions: [] } }),

  // Stub for edit — reuses askStream since backend has no separate edit endpoint
  askEdit: (docId, question, _qaId, signal) =>
    authFetch("/ask-stream", { document_id: docId, question }, signal),
};

export default api;
