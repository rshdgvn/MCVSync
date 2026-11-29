const SOCKET_HEADER = "X-Socket-ID";

let readSocketId: () => string | undefined = () => undefined;

export function setSocketIdSource(source: (() => string | undefined) | null): void {
  readSocketId = source ?? (() => undefined);
}

export function socketHeaders(): Record<string, string> {
  const socketId = readSocketId();
  return socketId ? { [SOCKET_HEADER]: socketId } : {};
}
