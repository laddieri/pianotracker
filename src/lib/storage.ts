export interface StorageInfo {
  persisted: boolean | null; // null = API unavailable
  usage?: number;
  quota?: number;
}

export async function requestPersist(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function storageInfo(): Promise<StorageInfo> {
  const s = navigator.storage;
  if (!s) return { persisted: null };
  const [persisted, est] = await Promise.all([s.persisted?.().catch(() => false) ?? null, s.estimate?.().catch(() => undefined)]);
  return { persisted, usage: est?.usage, quota: est?.quota };
}

export function mb(bytes: number | undefined): string {
  if (bytes === undefined) return "?";
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
