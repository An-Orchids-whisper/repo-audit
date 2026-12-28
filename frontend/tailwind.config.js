/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: { accent: { DEFAULT: '#2563eb', soft: 'rgba(37, 99, 235, 0.12)' } },
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'], mono: ['ui-monospace', 'Menlo', 'monospace'] },
      fontSize: { '2xs': ['11px', '16px'] },
    },
  },
  plugins: [],
}
