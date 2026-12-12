const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

export const API_URLS = {
  base: `${API_BASE_URL}/api`,
  auth: `${API_BASE_URL}/api/auth`,
  tickets: `${API_BASE_URL}/api/tickets`,
  facility: `${API_BASE_URL}/api/facility`,
};
