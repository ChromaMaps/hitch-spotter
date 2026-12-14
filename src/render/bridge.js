// Holder for the world renderer, filled once render/world.js loads (it is loaded lazily, so a
// machine without WebGL still gets the old renderer and the 2D top view).
export const R = { world: null };
