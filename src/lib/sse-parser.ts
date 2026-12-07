/**
 * Minimal Server-Sent Events parser (SMA-970) for `fetch` streams — the
 * browser `EventSource` can't POST. Feed it decoded text chunks as they
 * arrive; it calls `onEvent` once per complete event. Chunks may split an
 * event anywhere (even between `\r` and `\n`), carry several events, and use
 * LF, CRLF or CR line endings.
 */
export interface SseEvent {
  event: string;
  data: string;
}

export interface SseParser {
  push(chunk: string): void;
  /**
   * End of stream. Per the SSE spec an event without its closing blank line
   * is incomplete and is discarded, never half-dispatched.
   */
  flush(): void;
}

export function createSseParser(onEvent: (event: SseEvent) => void): SseParser {
  let buffer = '';
  let eventName = '';
  let dataLines: string[] = [];

  function dispatch() {
    if (dataLines.length > 0) {
      onEvent({ event: eventName || 'message', data: dataLines.join('\n') });
    }
    eventName = '';
    dataLines = [];
  }

  function processLine(line: string) {
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return; // comment / keep-alive
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') eventName = value;
    else if (field === 'data') dataLines.push(value);
  }

  function drain(final: boolean) {
    let start = 0;
    for (let i = 0; i < buffer.length; i++) {
      const ch = buffer[i];
      if (ch !== '\n' && ch !== '\r') continue;
      // A trailing `\r` may be the first half of a CRLF split across chunks.
      if (ch === '\r' && i === buffer.length - 1 && !final) break;
      processLine(buffer.slice(start, i));
      if (ch === '\r' && buffer[i + 1] === '\n') i++;
      start = i + 1;
    }
    buffer = buffer.slice(start);
  }

  return {
    push(chunk: string) {
      buffer += chunk;
      drain(false);
    },
    flush() {
      drain(true);
      buffer = '';
      eventName = '';
      dataLines = [];
    },
  };
}
