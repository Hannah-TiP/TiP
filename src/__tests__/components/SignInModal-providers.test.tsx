import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'kr' }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** SMA-948: even with the Kakao / Naver keys configured, the modal hides them. */
describe('SignInModal social buttons', () => {
  it('shows Apple but not Kakao / Naver when their keys are set', async () => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'kakao-key');
    vi.stubEnv('NEXT_PUBLIC_NAVER_CLIENT_ID', 'naver-id');
    const { default: SignInModal } = await import('@/components/SignInModal');
    render(<SignInModal isOpen onClose={() => {}} />);
    expect(screen.getByTestId('modal-apple-signin')).toBeTruthy();
    expect(screen.queryByTestId('modal-kakao-signin')).toBeNull();
    expect(screen.queryByTestId('modal-naver-signin')).toBeNull();
  });
});
