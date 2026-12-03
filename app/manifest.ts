import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Portale Arbitrale',
    short_name: 'Portale Arbitrale',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#F4F6F9',
    theme_color: '#0B1B3D',
    icons: [
      { src: '/tkd-launcher-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/tkd-launcher-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/tkd-launcher-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
