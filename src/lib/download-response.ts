export function isMp3Header(bytes: Uint8Array) {
  return (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || (bytes[0] === 0xff && typeof bytes[1] === "number" && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) === 0x02);
}
export function shouldVerifyMp3Start(status: number, range: string | null) {
  // A server that ignores a Range header still returns the complete file, so
  // its bytes must be checked even when the caller asked for a later offset.
  return status !== 206 || !range || /^bytes=0-/i.test(range);
}

export function downloadFailure(request: Request, message: string, status = 502) {
  if (request.headers.get("sec-fetch-dest") === "iframe") {
    const payload = JSON.stringify({ type: "download-error", message }).replace(/</g, "\\u003c");
    return new Response(`<!doctype html><title>Download unavailable</title><script>parent.postMessage(${payload},location.origin)</script>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'self'" } });
  }
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function verifiedMp3Stream(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const prefix = new Uint8Array(3);
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (length < prefix.length) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value.length) continue;
      chunks.push(value);
      const remaining = value.subarray(0, prefix.length - length);
      prefix.set(remaining, length);
      length += remaining.length;
    }
    if (isMp3Header(prefix.subarray(0, length))) {
      return new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
        },
        async pull(controller) {
          const next = await reader.read();
          if (next.done) controller.close();
          else controller.enqueue(next.value);
        },
        cancel(reason) { return reader.cancel(reason); },
      });
    }
  } catch {
    // An upstream stream can fail before it delivers its first bytes.
  }
  await reader.cancel().catch(() => {});
  return undefined;
}
