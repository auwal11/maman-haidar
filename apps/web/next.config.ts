import type { NextConfig } from 'next';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL;
const localApiOrigin = apiBase?.replace(/\/api\/v1\/?$/, '') || 'http://localhost:3001';

const nextConfig: NextConfig = {
  async rewrites() {
    if (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_API_BASE_URL) return [];
    return [{ source: '/api/v1/:path*', destination: `${localApiOrigin}/api/v1/:path*` }];
  }
};

export default nextConfig;
