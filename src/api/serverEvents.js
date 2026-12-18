import { BACKEND_BASE } from "./posApi";

const connections = new Map();
const CLOSE_DELAY_MS = 1000;

export function subscribeToServerEvents(path, eventName, handler) {
  // In pure offline standalone mode, return a safe noop cleanup function.
  return () => {};
}
