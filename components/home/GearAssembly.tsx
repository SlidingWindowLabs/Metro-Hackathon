'use client';

import { useState, type CSSProperties } from 'react';
import { Pause, Play } from 'lucide-react';
import { gears } from '@/lib/gear';

export function GearAssembly() {
  const [paused, setPaused] = useState(false);
  const Control = paused ? Play : Pause;

  return (
    <div
      className="gear-grid relative grid items-center p-3 sm:p-6 lg:p-8"
      data-paused={paused}
    >
      <svg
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
        {gears.map(
          ({ x, y, phase, direction, fill, teeth, r, pitch, path }) => (
            <g key={teeth} transform={`translate(${x} ${y})`}>
              <g transform={`rotate(${phase})`}>
                <g
                  className="gear-turn"
                  style={
                    {
                      // Every tooth advances at the same rate across the assembly.
                      animationDuration: `${teeth * 0.625}s`,
                      animationDirection: direction > 0 ? 'normal' : 'reverse',
                    } as CSSProperties
                  }
                >
                  <path d={path} fill={fill} fillRule="evenodd" />
                  <circle
                    r={r - 9}
                    fill="none"
                    stroke="var(--color-paper)"
                    strokeOpacity=".65"
                  />
                  <circle
                    cx={r - 9}
                    r={teeth === 32 ? 3.5 : 2.5}
                    fill={teeth === 32 ? 'var(--color-signal-orange)' : 'white'}
                  />
                  <circle
                    r={pitch - 15}
                    fill="none"
                    stroke="var(--color-ink)"
                    strokeOpacity=".5"
                    strokeDasharray="1 6"
                  />
                </g>
              </g>
              <path
                d="M-6 0h12M0-6v12"
                stroke="var(--color-ink)"
                strokeWidth="1"
              />
            </g>
          ),
        )}
      </svg>
      <button
        type="button"
        onClick={() => setPaused(!paused)}
        aria-label={paused ? 'Play gear animation' : 'Pause gear animation'}
        className="absolute right-2 bottom-2 grid size-9 place-items-center rounded-md border border-line bg-raised text-ink transition-colors hover:bg-selected hover:text-brand motion-reduce:hidden"
      >
        <Control size={15} fill="currentColor" aria-hidden />
      </button>
    </div>
  );
}
