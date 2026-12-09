'use client';

import Image, { type ImageProps } from 'next/image';
import { useState, type ReactNode } from 'react';

export function MediaImage({ alt, fallback, unavailable = null, ...props }: ImageProps & { fallback?: string; unavailable?: ReactNode }) {
  const [failed, setFailed] = useState<ImageProps['src'][]>([]);
  const src = failed.includes(props.src) ? fallback : props.src;
  if (!src || failed.includes(src)) return unavailable;
  return <Image {...props} alt={alt} src={src} onError={() => setFailed(values => [...values, src])}/>;
}
