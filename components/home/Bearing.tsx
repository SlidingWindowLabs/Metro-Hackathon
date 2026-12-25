const steel = [
  '#162335',
  '#647589',
  '#d6e2ef',
  '#fff',
  '#a0aec1',
  '#3a485c',
  '#111b2e',
  '#334359',
  '#95a5b9',
  '#e6eef8',
  '#526278',
  '#182335',
];
const face = [
  '#728297',
  '#f5faff',
  '#b9c6d6',
  '#ffffff',
  '#8e9caf',
  '#dbe4ed',
  '#f7fbff',
  '#909daf',
];

function Metal({
  id,
  colors,
  angle = 0,
}: {
  id: string;
  colors: string[];
  angle?: number;
}) {
  return (
    <linearGradient id={id} gradientTransform={`rotate(${angle} .5 .5)`}>
      {colors.map((color, i) => (
        <stop key={i} offset={i / (colors.length - 1)} stopColor={color} />
      ))}
    </linearGradient>
  );
}

export function Bearing() {
  return (
    <svg
      viewBox="0 0 600 460"
      aria-hidden="true"
      className="mx-auto my-4 w-full max-w-[580px] md:my-0"
    >
      <defs>
        <Metal id="rim" colors={steel} angle={90} />
        <Metal id="bore" colors={[...steel].reverse()} angle={90} />
        <Metal id="face" colors={face} angle={35} />
        <Metal id="bevel" colors={steel} angle={-45} />
        <radialGradient id="ball" cx=".32" cy=".23" r=".82">
          <stop stopColor="white" />
          <stop offset=".22" stopColor="#e4ebf4" />
          <stop offset=".46" stopColor="#8392a6" />
          <stop offset=".6" stopColor="#2c3b51" />
          <stop offset=".8" stopColor="#0c1627" />
          <stop offset="1" stopColor="#bdcde0" />
        </radialGradient>
        <radialGradient id="shadow">
          <stop stopColor="#243957" stopOpacity=".4" />
          <stop offset="1" stopColor="#243957" stopOpacity="0" />
        </radialGradient>
        <pattern
          id="draft"
          width="32"
          height="32"
          patternUnits="userSpaceOnUse"
        >
          <path d="M32 0H0V32" stroke="#739ace" strokeWidth=".8" fill="none" />
        </pattern>
        <radialGradient id="fade">
          <stop offset=".48" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id="grid">
          <rect width="600" height="460" fill="url(#fade)" />
        </mask>
        <path id="engraving" d="M-177 0a177 177 0 0 1 354 0" />
      </defs>
      <rect width="600" height="460" fill="url(#draft)" mask="url(#grid)" />
      <g fill="none" stroke="#87a9d8">
        <circle cx="300" cy="226" r="214" strokeDasharray="4 6" />
        <path d="M300 0v450M24 226h552" strokeDasharray="16 6 3 6" />
        <path d="M70 70h16m-8-8v16m414 297h16m-8-8v16" />
      </g>
      <ellipse cx="303" cy="411" rx="205" ry="30" fill="url(#shadow)" />
      <g transform="translate(258 198) rotate(30)">
        <path d="M0-193H81A144 193 0 0 1 81 193H0Z" fill="url(#rim)" />
        <path
          d="M76-193A144 193 0 0 1 76 193"
          fill="none"
          stroke="#fff"
          opacity=".4"
        />
        <g transform="scale(.75 1)">
          <circle r="193" fill="url(#bevel)" />
          <circle r="190" fill="url(#face)" stroke="#fff" />
          <circle r="169" fill="url(#rim)" stroke="white" />
          <circle r="162" fill="#101c2c" stroke="#536175" strokeWidth="3" />
          <circle r="141" fill="none" stroke="url(#bevel)" strokeWidth="28" />
          {Array.from({ length: 12 }, (_, i) => (
            <g
              key={i}
              transform={`rotate(${i * 30}) translate(140 0) rotate(${-i * 30})`}
            >
              <circle
                r="30"
                fill="#172438"
                stroke="url(#face)"
                strokeWidth="3"
              />
              <ellipse rx="29" ry="26" fill="url(#ball)" />
            </g>
          ))}
          <circle r="118" fill="url(#rim)" stroke="#172335" />
          <circle r="113" fill="url(#face)" stroke="#fff" />
          <circle r="94" fill="url(#bevel)" stroke="white" />
          <circle r="91" fill="url(#bore)" />
          <path d="M54-73A91 91 0 0 1 54 73A91 91 0 0 1 54-73" fill="#eff5fd" />
          <text
            fill="#354357"
            fontSize="15"
            letterSpacing="3"
            className="font-mono"
          >
            <textPath href="#engraving" startOffset="24%">
              6205
            </textPath>
          </text>
        </g>
      </g>
      <g stroke="currentColor" className="text-brand" fill="none">
        <path d="M380 146l66-66h118M183 317l-55 55H30" />
        <circle cx="380" cy="146" r="4" fill="currentColor" stroke="white" />
        <circle cx="183" cy="317" r="4" fill="currentColor" stroke="white" />
      </g>
      <g className="fill-brand font-mono text-[16px] font-medium">
        <text x="454" y="69">
          6205
        </text>
        <text x="30" y="361">
          Ø 52 mm
        </text>
      </g>
    </svg>
  );
}
