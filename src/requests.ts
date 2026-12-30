export class ApiError extends Error {
  constructor(
    public status: number,
    public retryAt = Date.now() + 60 * 60 * 1000,
  ) {
    super(
      status === 429
        ? `YNAB request limit reached. Resume after ${new Date(retryAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
        : status === 401
          ? "Your YNAB connection expired. Reconnect to continue."
          : status === 403 || status === 404
          ? "Unable to access this plan. Retry to check available plans."
          : "YNAB could not complete this request. Retry to load missing months.",
    );
  }
}
export async function get<T>(
  path: string,
  token: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch("https://api.ynab.com/v1" + path, {
    signal,
    method: "GET",
    headers: { Authorization: "Bearer " + token, Accept: "application/json" },
    redirect: "error",
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) {
    const retry = response.headers?.get("Retry-After");
    const retryAt =
      retry && /^\d+$/.test(retry)
        ? Date.now() + Number(retry) * 1000
        : retry
          ? Date.parse(retry)
          : NaN;
    throw new ApiError(
      response.status,
      Number.isFinite(retryAt) && retryAt > Date.now()
        ? retryAt
        : Date.now() + 60 * 60 * 1000,
    );
  }
  const body = await response.json();
  if (!body?.data || typeof body.data !== "object")
    throw new Error("YNAB returned an invalid response.");
  return body.data as T;
}
