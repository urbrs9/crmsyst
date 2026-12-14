import React from 'react';
import { usePhotoSrc } from '../../lib/photos';

/** <img> that understands stored photo references (decrypted on demand, cached in memory). */
const PhotoImg: React.FC<React.ImgHTMLAttributes<HTMLImageElement> & { src?: string }> = ({ src, alt = '', ...rest }) => {
  const url = usePhotoSrc(src);
  if (!url) return <span className="block w-full h-full animate-pulse bg-brand-accent/15" aria-hidden />;
  return <img src={url} alt={alt} {...rest} />;
};

export default PhotoImg;
