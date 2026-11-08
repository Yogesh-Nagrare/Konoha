import { EventEmitter } from "node:events";

const bus = new EventEmitter();
bus.setMaxListeners(0);

export const publish = (projectId, event) => bus.emit(String(projectId), { ...event, at: Date.now() });

export function subscribe(projectId, listener) {
  bus.on(String(projectId), listener);
  return () => bus.off(String(projectId), listener);
}