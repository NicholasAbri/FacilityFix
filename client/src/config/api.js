// On a phone, "localhost" refers to the phone itself. During local
// development, use the same LAN hostname that served the Vite app so both
// the PC and phone reach the backend running on the developer's computer.
const browserHostname =
  typeof window !== "undefined" ? window.location.hostname : "localhost";

const isLocalhost =
  browserHostname === "localhost" ||
  browserHostname === "127.0.0.1" ||
  browserHostname === "::1";

const configuredApiBaseUrl = import.meta.env.VITE_API_URL;

const API_BASE_URL = (
  import.meta.env.DEV && !isLocalhost
    ? \`http://\${browserHostname}:5000\`
    : configuredApiBaseUrl || "http://localhost:5000"
).replace(/\/+$/, "");

export const API_URLS = {
  base: \`\${API_BASE_URL}/api\`,
  auth: \`\${API_BASE_URL}/api/auth\`,
  tickets: \`\${API_BASE_URL}/api/tickets\`,
  facility: \`\${API_BASE_URL}/api/facility\`,
};
