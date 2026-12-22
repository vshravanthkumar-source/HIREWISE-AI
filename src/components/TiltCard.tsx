import React, { useRef, useState } from 'react';

export function TiltCard({
  children,
  className = '',
  maxTilt = 7,
  onClick,
  as = 'div',
  style,
}: {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  onClick?: () => void;
  as?: 'div' | 'button';
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [transform, setTransform] = useState('perspective(1000px) rotateX(0deg) rotateY(0deg)');

  function isTiltDisabled(): boolean {
    if (typeof window === 'undefined') return true;
    if (window.innerWidth < 768) return true;
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return true;
    }
    return false;
  }

  function handleMove(e: React.MouseEvent<HTMLElement>) {
    if (isTiltDisabled() || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const py = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    const rotateY = px * maxTilt * 2;
    const rotateX = -py * maxTilt * 2;
    setTransform(
      `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateZ(4px)`
    );
  }

  function handleLeave() {
    setTransform('perspective(1000px) rotateX(0deg) rotateY(0deg) translateZ(0px)');
  }

  const mergedStyle: React.CSSProperties = {
    ...style,
    transform,
    transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
    willChange: 'transform',
  };

  if (as === 'button') {
    return (
      <button
        ref={ref as React.RefObject<HTMLButtonElement>}
        type="button"
        onClick={onClick}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        className={className}
        style={mergedStyle}
      >
        {children}
      </button>
    );
  }

  return (
    <div
      ref={ref as React.RefObject<HTMLDivElement>}
      onClick={onClick}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={className}
      style={mergedStyle}
    >
      {children}
    </div>
  );
}
