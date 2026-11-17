// What the endpoints share of reading a request and answering it, on the standard Request and
// Response.

export function answer(status: number, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers });
}

export function isJson(type: string | null): boolean {
  return type?.split(';')[0].trim().toLowerCase() === 'application/json';
}

/** The body as text, or undefined once it is longer than `limit` bytes, read no further. */
export async function readUpTo(request: Request, limit: number): Promise<string | undefined> {
  if (Number(request.headers.get('content-length')) > limit) return undefined;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return undefined;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** A JSON object's fields, or undefined where the text is not one. */
export function objectOf(text: string): Record<string, unknown> | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}
