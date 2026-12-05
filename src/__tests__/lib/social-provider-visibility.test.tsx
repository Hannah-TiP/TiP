import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SocialSignInButtons from '@/components/SocialSignInButtons';
import { isSocialProviderVisible, VISIBLE_SOCIAL_PROVIDERS } from '@/lib/social-oauth';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'kr' }),
}));

/** SMA-948: Kakao / Naver are hidden from the sign-in UI, not removed. */
describe('social provider visibility (SMA-948)', () => {
  it('shows Apple and hides Kakao / Naver', () => {
    expect(VISIBLE_SOCIAL_PROVIDERS).toEqual(['apple']);
    expect(isSocialProviderVisible('apple')).toBe(true);
    expect(isSocialProviderVisible('kakao')).toBe(false);
    expect(isSocialProviderVisible('naver')).toBe(false);
  });

  it('keeps the Kakao / Naver buttons working for when they are listed again', () => {
    render(<SocialSignInButtons onProviderClick={() => {}} providers={['kakao', 'naver']} />);
    expect(screen.getByTestId('kakao-signin-button')).toBeTruthy();
    expect(screen.getByTestId('naver-signin-button')).toBeTruthy();
  });
});
