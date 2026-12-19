/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        alabaster: '#F3F5F5',
        surface: '#FFFFFF',
        pine: {
          DEFAULT: '#0F2329',
          deep: '#0A191E',
          muted: '#1A343C',
        },
        cobalt: {
          DEFAULT: '#1769FF',
          hover: '#0F56D9',
          soft: '#EEF4FF',
          border: '#C7DBFF',
        },
        amberhub: '#F4CF47',
        iceteal: '#BCEBF2',
        periwinkle: '#D9E2FE',
        ink: {
          DEFAULT: '#0F2329',
          secondary: '#4B5D60',
          muted: '#64748B',
        },
        line: {
          DEFAULT: '#E1E6E6',
          strong: '#CBD5D5',
        },
      },
      fontFamily: {
        sans: ['Outfit', 'Noto Sans Devanagari', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        soft: '0 2px 6px rgba(15, 35, 41, 0.04), 0 12px 32px -12px rgba(15, 35, 41, 0.08)',
        mega: '0 24px 64px -16px rgba(15, 35, 41, 0.16), 0 4px 16px -4px rgba(15, 35, 41, 0.06)',
        float: '0 24px 60px -18px rgba(10, 25, 30, 0.34), 0 6px 20px -6px rgba(10, 25, 30, 0.18)',
        paper: '0 18px 44px -14px rgba(15, 35, 41, 0.2), 0 4px 12px -4px rgba(15, 35, 41, 0.07)',
        cobalt: '0 12px 28px -10px rgba(23, 105, 255, 0.42), 0 4px 10px -4px rgba(23, 105, 255, 0.24)',
        emerald: '0 12px 28px -10px rgba(22, 163, 106, 0.42), 0 4px 10px -4px rgba(22, 163, 106, 0.22)',
        amberhub: '0 20px 44px -18px rgba(156, 118, 12, 0.28), 0 4px 14px -4px rgba(156, 118, 12, 0.12)',
        iceteal: '0 20px 44px -18px rgba(18, 104, 122, 0.26), 0 4px 14px -4px rgba(18, 104, 122, 0.12)',
      },
    },
  },
  plugins: [],
};
