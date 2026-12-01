import type { NextConfig } from 'next';
import withBundleAnalyzer from '@next/bundle-analyzer';

const withAnalyzer = withBundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});

const nextConfig: NextConfig = {
  // Enable standalone output for Docker deployment
  output: 'standalone',

  // SMA-921: keep the staging site out of search results. Matched on the Host
  // header so production is never affected; robots.txt stays crawlable so
  // search engines can see the noindex and drop already-indexed staging URLs.
  async headers() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'staging.travelinyourpocket.com' }],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ];
  },

  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'tip-s3-bucket.s3.us-west-1.amazonaws.com',
      },
    ],
  },
};

export default withAnalyzer(nextConfig);
