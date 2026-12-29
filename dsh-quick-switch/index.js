/**
 * Host entry for the Quick Switch session palette.
 *
 * All UI, shortcut registration, instant metadata filtering, and session
 * navigation live in the browser bundle (`./client.js`). This entry keeps the
 * plugin active in the Cordis Loader so `dsh-client-modules` serves its client
 * half.
 *
 * @module @local/dsh-quick-switch
 */

export const name = 'quick-switch'

/**
 * Activate the Host placeholder without adding Host-side services or routes.
 */
export function apply() {}
