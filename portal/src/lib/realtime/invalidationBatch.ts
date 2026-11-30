import type { QueryClient, QueryKey } from "@tanstack/react-query";

const BATCH_MS = 300;

export function createInvalidationBatch(client: Pick<QueryClient, "invalidateQueries">, batchMs = BATCH_MS) {
  const pending = new Map<string, QueryKey>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  function flush(): void {
    timer = null;
    const keys = [...pending.values()];
    pending.clear();
    keys.forEach((queryKey) => void client.invalidateQueries({ queryKey }));
  }

  return (keys: readonly QueryKey[]): void => {
    keys.forEach((key) => pending.set(JSON.stringify(key), key));
    timer ??= setTimeout(flush, batchMs);
  };
}
