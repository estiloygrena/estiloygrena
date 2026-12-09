import { ImageResponse } from 'next/og';
export const size = { width: 64, height: 64 };
export const contentType = 'image/png';
export default function Icon() {
  return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#101010', color: '#fff', fontSize: 27, fontWeight: 700, letterSpacing: -2 }}>E&amp;G</div>, size);
}
