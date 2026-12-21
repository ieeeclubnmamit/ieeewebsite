/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      borderRadius: { md: '2px', lg: '2px', xl: '3px', '2xl': '3px', '3xl': '4px' },
      colors: {
        ink: { DEFAULT: '#06090C', 2: '#0B1117', 3: '#121A22' },
        paper: '#EBE8E4',
        electric: '#0090FF',
        sky: '#00B0F7',
        signal: '#FFB020',
        ieee: {
          black: '#06090C',
          blue: '#0090FF',
          teal: '#00B0F7',
          dark: '#06090C',
          surface: '#0A0F14',
          card: '#0D141B',
          border: '#1B2630'
        }
      },
      fontFamily: {
        display: ['var(--font-display)'],
        heading: ['var(--font-heading)'],
        body: ['var(--font-sans)'],
        mono: ['var(--font-mono)'],
        sans: ['var(--font-sans)'],
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(24px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'blink': { '0%, 100%': { opacity: '1' }, '50%': { opacity: '0' } },
        'float': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        'pulse-glow': {
          '0%, 100%': { opacity: '1', filter: 'brightness(1)' },
          '50%': { opacity: '0.8', filter: 'brightness(1.2)' },
        },
        'gradient-shift': {
          '0%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
          '100%': { backgroundPosition: '0% 50%' },
        }
      },
      animation: {
        'fade-up': 'fade-up 600ms ease-out forwards',
        'fade-in': 'fade-in 600ms ease-out forwards',
        'blink': 'blink 1s step-end infinite',
        'float': 'float 4s ease-in-out infinite',
        'pulse-glow': 'pulse-glow 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'gradient-shift': 'gradient-shift 5s ease infinite',
      }
    },
  },
  plugins: [],
}
