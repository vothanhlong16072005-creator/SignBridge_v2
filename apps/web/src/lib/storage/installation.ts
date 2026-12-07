const STORAGE_KEY = "signbridge_installation_id";

function generateUuidV4(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-000000000001";
}

export function getOrCreateInstallationId(): string {
  if (typeof window === "undefined") {
    return "00000000-0000-4000-8000-000000000001";
  }
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (
      existing &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        existing,
      )
    ) {
      return existing;
    }
    const created = generateUuidV4();
    window.localStorage.setItem(STORAGE_KEY, created);
    return created;
  } catch {
    return generateUuidV4();
  }
}

