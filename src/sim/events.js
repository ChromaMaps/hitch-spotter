// Tiny event bus: the sim announces what happened; audio and UI decide how to show it.
// sim/ never imports from ui/, render/ or input/.
const handlers = {};
export function on(type, fn) { (handlers[type] ||= []).push(fn); }
export function emit(type, ...args) { for (const fn of handlers[type] || []) fn(...args); }
