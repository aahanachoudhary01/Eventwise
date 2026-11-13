export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      credentials: "include",
      headers: options.body ? { "Content-Type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your internet connection and try again.");
  }

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    // Login chala gaya (session expire): app ko batao, wo login page pe le jaayegi
    if (res.status === 401 && !path.startsWith("/auth/")) {
      window.dispatchEvent(new Event("auth:expired"));
    }
    const serverMessage: string | undefined = typeof data?.error === "string" ? data.error : undefined;
    const message =
      serverMessage === "Validation failed"
        ? "Please check the details you entered"
        : res.status >= 502 && res.status <= 504
          ? "The server is waking up or busy. Please try again in a few seconds."
          : (serverMessage ?? "Something went wrong");
    throw new ApiError(res.status, message);
  }
  return data as T;
}