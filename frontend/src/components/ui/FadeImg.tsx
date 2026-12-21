"use client";

import { ImgHTMLAttributes, useCallback, useState } from "react";

export default function FadeImg({ className = "", ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const [shown, setShown] = useState(false);
  const ref = useCallback((el: HTMLImageElement | null) => { if (el?.complete) setShown(true); }, []);
  return <img ref={ref} {...props} onLoad={() => setShown(true)} onError={() => setShown(true)}
    className={`${className} transition-opacity duration-200 ease-out ${shown ? "opacity-100" : "opacity-0"}`} />;
}
