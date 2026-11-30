const SETTLE_MS = 150;

export function createCatchUp(refetch: () => void, settleMs = SETTLE_MS): { subscribed: () => void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;

  function cancel(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  return {
    subscribed: () => {
      cancel();
      timer = setTimeout(() => {
        timer = null;
        refetch();
      }, settleMs);
    },
    cancel,
  };
}
