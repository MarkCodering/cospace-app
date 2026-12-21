// The game layer: the company simulation (shared/game), its interface and the
// city around the house. main.js calls the hooks below and nothing else.

/**
 * @param {{ stage: object, controls: object, house: object, monitor: object, sky: object,
 *   net: object, ui: object, tv: object, getRoom: () => object | null }} ctx
 */
export function initGame(ctx) {
  return {
    ctx,
    city: null,
    /** The 3D city finished loading: `{ bay, map, drive }`. */
    attachCity(city) {
      this.city = city;
    },
    /** The server let the player into a city (a room). */
    enterCity() {},
    /** Every rendered frame. */
    frame() {},
    /** Text for the "press E" prompt while walking in the house, or null. */
    prompt() {
      return null;
    },
    /** E was pressed in the house: true when a game hotspot used it. */
    interact() {
      return false;
    },
  };
}
