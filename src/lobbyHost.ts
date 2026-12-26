/**
 * Host of the lobby server. Same origin by default (the worker serves the client, or Vite proxies
 * `/parties` in dev); set `VITE_LOBBY_HOST` at build time when the client is hosted elsewhere.
 */
export const lobbyHost: string = import.meta.env.VITE_LOBBY_HOST || location.host
