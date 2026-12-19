export function BrandMark({
  size = 28,
  tone = 'light',
}: {
  size?: number;
  tone?: 'light' | 'dark';
}) {
  const fill = tone === 'dark' ? '#FFFFFF' : '#0F2329';
  const stroke = tone === 'dark' ? '#FFFFFF' : '#0F2329';
  const check = tone === 'dark' ? '#1769FF' : '#22C55E';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Receipt mark with folded corner and serrated bottom edge */}
      <path
        d="M6 4.5C6 3.67157 6.67157 3 7.5 3H19.5L26 9.5V28.2C26 28.65 25.46 28.88 25.13 28.57L22.5 26.1L19.87 28.57C19.54 28.88 19.01 28.88 18.68 28.57L16 26.1L13.32 28.57C12.99 28.88 12.46 28.88 12.13 28.57L9.5 26.1L6.87 28.57C6.54 28.88 6 28.65 6 28.2V4.5Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M19.5 3V8.2C19.5 8.91797 20.082 9.5 20.8 9.5H26"
        stroke={tone === 'dark' ? '#0F2329' : '#94A3B8'}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M11.2 16.4L14.4 19.6L20.8 13.2"
        stroke={check}
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
