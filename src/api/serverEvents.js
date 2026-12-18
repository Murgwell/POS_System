const listeners = new Map();

function key(path, eventName) {
  return `${path}::${eventName}`;
}

export function emitServerEvent(path, eventName, payload = {}) {
  const k = key(path, eventName);
  const handlers = listeners.get(k);
  if (handlers) {
    const event = { data: JSON.stringify(payload) };
    handlers.forEach((handler) => {
      try {
        handler(event);
      } catch {
        // ignore listener errors
      }
    });
  }

  // Cross-tab notification
  try {
    localStorage.setItem(
      "pos_local_event",
      JSON.stringify({ path, eventName, payload, ts: Date.now() })
    );
  } catch {
    // ignore storage errors
  }
}

export function subscribeToServerEvents(path, eventName, handler) {
  const k = key(path, eventName);
  if (!listeners.has(k)) listeners.set(k, new Set());
  listeners.get(k).add(handler);

  const onStorage = (e) => {
    if (e.key !== "pos_local_event" || !e.newValue) return;
    try {
      const msg = JSON.parse(e.newValue);
      if (msg.path === path && msg.eventName === eventName) {
        handler({ data: JSON.stringify(msg.payload ?? {}) });
      }
    } catch {
      // ignore malformed events
    }
  };

  window.addEventListener("storage", onStorage);

  return () => {
    listeners.get(k)?.delete(handler);
    window.removeEventListener("storage", onStorage);
  };
}
