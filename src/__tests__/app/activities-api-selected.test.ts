import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { GET } from '@/app/api/activities/route';

describe('GET /api/activities — selected filter (SMA-975)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });
  });

  it('forwards selected=true to backend', async () => {
    await GET(new NextRequest('http://localhost:3000/api/activities?selected=true&language=kr'));

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('/api/v2/activities?');
    expect(calledUrl).toContain('selected=true');
  });

  it('omits selected when not provided', async () => {
    await GET(new NextRequest('http://localhost:3000/api/activities?city_id=3'));

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).not.toContain('selected=');
  });
});
