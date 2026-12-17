/**
 * Run a provider's parser without letting a bug in it drop the request.
 * A throwing parser (malformed data, unexpected shape) falls back to an empty
 * decoded map — the row is still shown with its raw parameters.
 */
export function safeParseParams(
  provider: { name: string; parseParams: (url: string, body: unknown) => Record<string, unknown> },
  url: string,
  body: unknown
): Record<string, string | undefined> {
  try {
    return provider.parseParams(url, body) as Record<string, string | undefined>;
  } catch (err) {
    console.warn(`[TagDragon] ${provider.name} parser failed:`, err);
    return {};
  }
}
