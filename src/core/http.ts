import axios, { type AxiosInstance } from "axios";
import type { SiyuanConfig } from "./types.js";

export function createHttpClient(config: SiyuanConfig): AxiosInstance {
  return axios.create({
    baseURL: config.baseUrl,
    timeout: config.timeout,
    // Kernel endpoints return JSON directly; redirects must not move credentials.
    adapter: "http",
    maxRedirects: 0,
    maxContentLength: 32 * 1024 * 1024,
    headers: {
      Authorization: `Token ${config.token}`,
      "Content-Type": "application/json"
    }
  });
}
