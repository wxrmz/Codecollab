import axios from "axios";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

const api = axios.create({ baseURL: API_URL, withCredentials: true });

api.interceptors.response.use(undefined, (err) => {
  const url: string = err?.config?.url ?? "";
  if (axios.isAxiosError(err) && err.response?.status === 401 && !url.startsWith("/api/auth/")) {
    window.location.assign("/login");
  }
  return Promise.reject(err);
});

export function errMsg(err: unknown, fallback: string): string {
  if (!axios.isAxiosError(err)) return fallback;
  if (!err.response) return "Server is unreachable.";
  const detail = err.response.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && typeof detail[0]?.msg === "string") {
    return detail[0].msg.replace(/^Value error, /, "");
  }
  if (err.response.status === 429) return "Too many requests, try again in a minute.";
  return fallback;
}

export default api;
