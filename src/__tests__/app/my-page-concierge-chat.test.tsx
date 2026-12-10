import type { AnchorHTMLAttributes } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MyPageUpcomingTravels from '@/app/my-page/page';
import { apiClient } from '@/lib/api-client';
import { getTripsWithVersions, type TripWithVersion } from '@/lib/trip-utils';
import en from '@/translations/en.json';
import type { AIChatSessionWithTrip } from '@/types/ai-chat';
import type { Trip } from '@/types/trip';

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/components/Footer', () => ({
  default: () => <div>Footer</div>,
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    lang: 'en' as const,
    setLang: vi.fn(),
    t: (key: string) => (en as Record<string, string>)[key] ?? key,
  }),
}));

vi.mock('@/lib/trip-utils', () => ({
  getTripsWithVersions: vi.fn(),
}));

vi.mock('@/lib/api-client', () => ({
  apiClient: { listChatSessions: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const welcomeTrip = { id: 7, user_id: 1, status: 'draft', schema_version: 1 } as unknown as Trip;

const welcomeSession: AIChatSessionWithTrip = {
  session: { id: 70, user_id: 1, trip_id: 7, status: 'ai', is_welcome: true },
  trip: welcomeTrip,
};

// The signup chat's trip has no title yet.
const untitled: TripWithVersion = {
  trip: welcomeTrip,
  currentVersion: { id: 71, trip_id: 7, adults: 0, kids: 0, schema_version: 1 },
  activeQuote: null,
};

describe('MyPage concierge chat (SMA-991)', () => {
  it('shows the chat opened at signup, linking to the concierge', async () => {
    vi.mocked(getTripsWithVersions).mockResolvedValue([untitled]);
    vi.mocked(apiClient.listChatSessions).mockResolvedValue([welcomeSession]);

    render(<MyPageUpcomingTravels />);

    const card = await screen.findByTestId('my-page-concierge-chat');
    expect(card.getAttribute('href')).toBe('/concierge');
    expect(card.textContent).toContain(en['my_page.concierge_chat_title']);
    expect(card.textContent).toContain(en['my_page.concierge_chat_open']);
    // The untitled trip falls back to the localized "New Trip".
    expect((await screen.findAllByText(en['chat.new_trip'])).length).toBeGreaterThan(0);
  });

  it('hides the card when the customer has no chat', async () => {
    vi.mocked(getTripsWithVersions).mockResolvedValue([]);
    vi.mocked(apiClient.listChatSessions).mockResolvedValue([]);

    render(<MyPageUpcomingTravels />);

    await screen.findByText(en['my_page.no_upcoming_trips']);
    expect(screen.queryByTestId('my-page-concierge-chat')).toBeNull();
  });

  it('still renders the trips when the chat list fails to load', async () => {
    vi.mocked(getTripsWithVersions).mockResolvedValue([untitled]);
    vi.mocked(apiClient.listChatSessions).mockRejectedValue(new Error('offline'));

    render(<MyPageUpcomingTravels />);

    expect((await screen.findAllByText(en['chat.new_trip'])).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('my-page-concierge-chat')).toBeNull();
  });
});
