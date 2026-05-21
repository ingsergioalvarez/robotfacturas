/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"DM Sans"', 'system-ui', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Consolas', 'monospace'],
      },
      colors: {
        brand: {
          50: '#eef4fb',
          100: '#d6e6f5',
          200: '#adc8e8',
          300: '#7aa3d4',
          400: '#4a7ab8',
          500: '#1e4d7b',
          600: '#173d63',
          700: '#122f4d',
          800: '#0d2238',
          900: '#091a2c',
        },
        surface: {
          DEFAULT: '#f4f6f9',
          card: '#ffffff',
          muted: '#eef1f6',
        },
      },
      boxShadow: {
        card: '0 1px 3px rgba(15, 23, 42, 0.06), 0 4px 12px rgba(15, 23, 42, 0.04)',
        sidebar: '4px 0 24px rgba(15, 23, 42, 0.08)',
      },
    },
  },
  plugins: [],
};
