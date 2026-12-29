
const getBaseUrl = (): string => {
  const envUrl = (import.meta.env.VITE_API_URL || "/api/v1").trim().replace(/\/+$/, "");
  return envUrl.endsWith("/api/v1") ? envUrl : `${envUrl}/api/v1`;
};
const BASE_URL = getBaseUrl();


const TOKEN_CACHE_TTL_MS = 15_000;

type TokenCacheEntry = {
  sessionId: string | null;
  token: string;
  cachedAt: number;
};

let tokenCache: TokenCacheEntry | null = null;

interface CustomRequestInit extends RequestInit {
  token?: string;
}

function clearTokenCache() {
  tokenCache = null;
}

// Enhanced token retrieval that works with both global Clerk and React SDK
async function getCachedClerkToken(): Promise<string | undefined> {
  // Use the Clerk session token only (never the dev-browser JWT)
  if (typeof window !== "undefined" && (window as any).Clerk) {
    try {
      const clerk = (window as any).Clerk;
      const session = clerk?.session;
      const sessionId = session?.id ?? null;
      
      if (!session || !sessionId) {
        clearTokenCache();
        return undefined;
      }

      if (
        tokenCache &&
        tokenCache.sessionId === sessionId &&
        Date.now() - tokenCache.cachedAt < TOKEN_CACHE_TTL_MS
      ) {
        return tokenCache.token;
      }

      const token = await session.getToken();
      if (!token) {
        clearTokenCache();
        return undefined;
      }
      
      tokenCache = {
        sessionId,
        token,
        cachedAt: Date.now(),
      };
      return token;
    } catch (err) {
      console.debug("Method 2 failed:", err);
    }
  }

  clearTokenCache();
  return undefined;
}

/**
 * Low-level fetch helper that prepends BASE_URL, attaches the Clerk Bearer token,
 * validates response.ok, and returns the raw Response (useful for CSV/HTML blobs).
 */
export async function apiFetchRaw(
  path: string,
  options: CustomRequestInit = {}
): Promise<Response> {
  const normalizedPath = path.startsWith("/api/v1")
    ? path.slice("/api/v1".length)
    : path;
  const pathWithSlash = normalizedPath.startsWith("/") ? normalizedPath : `/${normalizedPath}`;
  const url = path.startsWith("http") ? path : `${BASE_URL}${pathWithSlash}`;

  // Get token either passed explicitly or from global Clerk session
  let token = options.token;
  if (!token) {
    token = await getCachedClerkToken();
  }

  const headers = new Headers(options.headers || {});

  // Set Content-Type by default to JSON unless already set or sending FormData/GET
  if (
    !headers.has("Content-Type") &&
    !(options.body instanceof FormData) &&
    options.body !== undefined
  ) {
    headers.set("Content-Type", "application/json");
  }

  // Attach token if present
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    clearTokenCache();
  }

  if (!response.ok) {
    let errorMessage = "An error occurred during the API request.";
    try {
      const errorData = await response.json();
      if (Array.isArray(errorData.detail)) {
        errorMessage = errorData.detail.map((d: any) => `${d.loc ? d.loc.join('.') + ': ' : ''}${d.msg || JSON.stringify(d)}`).join("; ");
      } else if (typeof errorData.detail === "string") {
        errorMessage = errorData.detail;
      } else if (typeof errorData.detail === "object" && errorData.detail !== null) {
        errorMessage = JSON.stringify(errorData.detail);
      } else if (errorData.message) {
        errorMessage = errorData.message;
      }
    } catch {
      // JSON parsing failed, use statusText
      errorMessage = response.statusText || errorMessage;
    }

    const error: any = new Error(errorMessage);
    error.status = response.status;
    throw error;
  }

  return response;
}

/**
 * Robust API fetch helper that prepends the base URL, automatically
 * fetches and attaches the Clerk Bearer token from the global Clerk instance,
 * and handles response validation.
 */
export async function apiFetch<T = any>(
  path: string,
  options: CustomRequestInit = {}
): Promise<T> {
  const response = await apiFetchRaw(path, options);

  // Handle empty or 204 No Content responses gracefully
  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
}
