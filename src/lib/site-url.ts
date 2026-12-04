import { Capacitor } from "@capacitor/core";
export function resolvePublicSite(
  native: boolean,
  origin: string,
  pathname: string,
) {
  return native
    ? "https://langwangluoji.github.io/together-diary/"
    : origin + pathname;
}
export function publicSite() {
  return resolvePublicSite(
    Capacitor.isNativePlatform(),
    location.origin,
    location.pathname,
  );
}
