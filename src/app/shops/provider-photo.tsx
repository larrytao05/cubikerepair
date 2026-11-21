"use client";

import { useState } from "react";

export default function ProviderPhoto({ src, alt }: { src: string | null; alt: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showPhoto = src !== null && src !== failedSrc;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="directory-photo"
      src={showPhoto ? src : "/provider-photo-unavailable.webp"}
      alt={showPhoto && alt ? alt : "Provider photo unavailable"}
      ref={image => {
        if (showPhoto && image?.complete && image.naturalWidth === 0) setFailedSrc(src);
      }}
      onError={() => { if (showPhoto) setFailedSrc(src); }}
    />
  );
}
