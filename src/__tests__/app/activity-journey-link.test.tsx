// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ActivityDetailPage from '@/app/activity/[id]/page';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { apiClient } from '@/lib/api-client';
import type { Activity } from '@/types/activity';
import type { SignatureJourney } from '@/types/signatureJourney';

/** SMA-1097: a package linked to a Signature Journey opens the journey's page. */

const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => {
  const router = { push: vi.fn(), replace, back: vi.fn() };
  return { useParams: () => ({ id: 'amangati' }), useRouter: () => router };
});
vi.mock('@/components/Footer', () => ({ default: () => null }));
vi.mock('@/components/reviews/EntityReviews', () => ({ default: () => null }));
vi.mock('@/lib/api-client', () => ({
  apiClient: { getActivityBySlug: vi.fn(), getSignatureJourneyById: vi.fn() },
}));

const amangati: Activity = {
  id: 6,
  slug: 'amangati',
  kind: 'package',
  status: 'published',
  name: { en: 'Amangati' },
  is_selected: false,
  schema_version: 1,
};

function open(activity: Activity) {
  vi.mocked(apiClient.getActivityBySlug).mockResolvedValue(activity);
  return render(
    <LanguageProvider initialLang="en">
      <ActivityDetailPage />
    </LanguageProvider>,
  );
}

const journey = (status: SignatureJourney['status']) =>
  ({ id: 5, slug: 'amangati-2027', status }) as SignatureJourney;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('/activity/[id] linked to a Signature Journey', () => {
  it('opens the journey page', async () => {
    vi.mocked(apiClient.getSignatureJourneyById).mockResolvedValue(journey('published'));
    open({ ...amangati, signature_journey_id: 5 });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/signature-journeys/amangati-2027'));
    expect(screen.queryByRole('heading', { level: 1, name: 'Amangati' })).toBeNull();
  });

  it.each([
    ['is not published', () => Promise.resolve(journey('draft'))],
    ['cannot be loaded', () => Promise.reject(new Error('gone'))],
  ])('shows the package itself when the journey %s', async (_case, load) => {
    vi.mocked(apiClient.getSignatureJourneyById).mockImplementation(load);
    open({ ...amangati, signature_journey_id: 5 });
    await screen.findByRole('heading', { level: 1, name: 'Amangati' });
    expect(replace).not.toHaveBeenCalled();
  });

  it('does not navigate once the visitor has left the page', async () => {
    let resolve!: (j: SignatureJourney) => void;
    vi.mocked(apiClient.getSignatureJourneyById).mockReturnValue(new Promise((r) => (resolve = r)));
    const { unmount } = open({ ...amangati, signature_journey_id: 5 });
    await waitFor(() => expect(apiClient.getSignatureJourneyById).toHaveBeenCalled());
    unmount();
    resolve(journey('published'));
    await Promise.resolve();
    await Promise.resolve();
    expect(replace).not.toHaveBeenCalled();
  });

  it('does not look for a journey when the package has no link', async () => {
    open(amangati);
    await screen.findByRole('heading', { level: 1, name: 'Amangati' });
    expect(apiClient.getSignatureJourneyById).not.toHaveBeenCalled();
  });
});
