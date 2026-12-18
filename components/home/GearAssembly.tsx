'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { gears } from '@/lib/gear';

export function GearAssembly() {
  const ref = useRef<SVGSVGElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let visible = false;
    const update = () => setPlaying(visible && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(el);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  return (
    <svg
      ref={ref}
      viewBox="0 0 440 338"
      aria-hidden="true"
      focusable="false"
      data-gears=""
      className="block w-full"
    >
      <g fill="none" stroke="var(--color-steel-7)" strokeWidth=".75">
        <path d="M17 26h406v286H17zM17 42V26h16m374 0h16v16M17 296v16h16m374 0h16v-16" />
        <path
          d="M17 174h406M143 26v286M311 26v286M17 317h406"
          strokeDasharray="4 5"
        />
        {Array.from({ length: 21 }, (_, i) => (
          <path key={i} d={`M${20 + i * 20} 312v${i % 5 === 0 ? -11 : -5}`} />
        ))}
      </g>
      {gears.map(({ x, y, phase, direction, fill, teeth, r, pitch, path }) => (
        <g key={teeth} transform={`translate(${x} ${y})`}>
          <g transform={`rotate(${phase})`}>
            <g
              className="gear-turn"
              style={
                {
                  '--gear-duration': `${(24 * teeth) / 32}s`,
                  '--gear-direction': direction === 1 ? 'normal' : 'reverse',
                  animationPlayState: playing ? 'running' : 'paused',
                } as CSSProperties
              }
            >
              <path d={path} fill={fill} fillRule="evenodd" />
              <circle
                r={r - 9}
                fill="none"
                stroke="var(--color-paper)"
                strokeOpacity=".55"
              />
              <circle
                r={pitch - 15}
                fill="none"
                stroke="var(--color-on-yellow)"
                strokeOpacity=".5"
                strokeDasharray="1 6"
              />
            </g>
          </g>
          <path
            d="M-6 0h12M0-6v12"
            stroke="var(--color-on-yellow)"
            strokeWidth="1"
          />
        </g>
      ))}
    </svg>
  );
}
