// Which theme a route shows (DESIGN.md 9.16): decided on the server from the route's default and the ?theme= address
// parameter, so the server HTML and the browser agree. Nothing here reads the browser or saves anything.

export const SOFT_CLUB = "soft-club";
export type ThemeName = "dark" | typeof SOFT_CLUB;

/** `?theme=soft-club` previews soft-club, `?theme=dark` forces dark, anything else (or nothing) keeps the route's own default. */
export function resolveTheme(routeDefault: ThemeName, param: string | string[] | undefined): ThemeName {
  const value = Array.isArray(param) ? param[0] : param;
  if (value === SOFT_CLUB) return SOFT_CLUB;
  if (value === "dark") return "dark";
  return routeDefault;
}
