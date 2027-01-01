/**
 * Client-platform header for the Next.js API proxy layer (SMA-1084).
 *
 * The backend records which client sent each concierge message and which client
 * an account was created from (SMA-1105). Every request
 * this server-side proxy forwards comes from the web site, so it identifies
 * itself as `web` (the mobile app sends its own value). Spread the result into
 * the backend fetch `headers` object:
 *
 *   headers: { ...clientPlatformHeader(), ...languageHeader(request) }
 */
export const CLIENT_PLATFORM_HEADER_NAME = 'X-Client-Platform';
export const WEB_CLIENT_PLATFORM = 'web';

export function clientPlatformHeader(): Record<string, string> {
  return { [CLIENT_PLATFORM_HEADER_NAME]: WEB_CLIENT_PLATFORM };
}
