import { describe, expect, it } from 'vitest';
import { createSseParser, type SseEvent } from '@/lib/sse-parser';

function parse(chunks: string[], flush = true): SseEvent[] {
  const events: SseEvent[] = [];
  const parser = createSseParser((e) => events.push(e));
  for (const chunk of chunks) parser.push(chunk);
  if (flush) parser.flush();
  return events;
}

describe('createSseParser (SMA-970)', () => {
  it('parses several events in one chunk', () => {
    expect(parse(['event: delta\ndata: {"text":"Hi"}\n\nevent: reset\ndata: {}\n\n'])).toEqual([
      { event: 'delta', data: '{"text":"Hi"}' },
      { event: 'reset', data: '{}' },
    ]);
  });

  it('reassembles an event split across chunks at any point', () => {
    const raw = 'event: delta\ndata: {"text":"안녕하세요"}\n\n';
    for (let cut = 1; cut < raw.length; cut++) {
      expect(parse([raw.slice(0, cut), raw.slice(cut)])).toEqual([
        { event: 'delta', data: '{"text":"안녕하세요"}' },
      ]);
    }
  });

  it('handles CRLF line endings, including a CR/LF pair split across chunks', () => {
    expect(parse(['event: done\r', '\ndata: {"a":1}\r\n\r', '\n'])).toEqual([
      { event: 'done', data: '{"a":1}' },
    ]);
  });

  it('handles bare CR line endings', () => {
    expect(parse(['event: status\rdata: {"stage":"x"}\r\r'])).toEqual([
      { event: 'status', data: '{"stage":"x"}' },
    ]);
  });

  it('joins multi-line data, ignores comments, defaults the event name', () => {
    expect(parse([': keep-alive\n\ndata: a\ndata: b\n\n'])).toEqual([
      { event: 'message', data: 'a\nb' },
    ]);
  });

  it('ignores `: ping` keep-alive comments between, inside and split across events', () => {
    expect(
      parse([
        ': ping\n\n',
        'event: delta\n: ping\ndata: {"text":"a"}\n\n',
        ': pi',
        'ng\r\n\r\n',
        ': ping\n\nevent: done\ndata: {}\n\n: ping\n\n',
      ]),
    ).toEqual([
      { event: 'delta', data: '{"text":"a"}' },
      { event: 'done', data: '{}' },
    ]);
  });

  it('drops an event left incomplete at end of stream', () => {
    expect(parse(['event: delta\ndata: {"text":"x"}\n\nevent: done\ndata: {"tru'])).toEqual([
      { event: 'delta', data: '{"text":"x"}' },
    ]);
  });
});
