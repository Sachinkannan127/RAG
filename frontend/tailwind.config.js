/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        heading: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        xs: ['12px', { lineHeight: '16px' }],
        sm: ['14px', { lineHeight: '20px' }],
        base: ['16px', { lineHeight: '26px' }],
        xl: ['20px', { lineHeight: '28px' }],
        '2xl': ['24px', { lineHeight: '32px' }],
        '3xl': ['32px', { lineHeight: '40px' }],
        '4xl': ['48px', { lineHeight: '56px' }],
      },
      colors: {
        canvas: {
          dark: '#0B0D12',
          light: '#FAFAF9',
        },
        surface: {
          dark: '#141821',
          light: '#FFFFFF',
        },
        stroke: {
          dark: '#232938',
          light: '#E2E8F0',
        },
        ink: {
          dark: '#F5F6F8',
          'dark-muted': '#9AA3B5',
          light: '#0F172A',
          'light-muted': '#475569',
        },
        accent: {
          indigo: '#6366F1',
          gold: '#E6B655',
        },
        status: {
          success: '#34D399',
          danger: '#F87171',
        },
      },
      boxShadow: {
        'glow-indigo': '0 0 24px -4px rgba(99, 102, 241, 0.35)',
        'glow-gold': '0 0 24px -4px rgba(230, 182, 85, 0.28)',
        'glow-soft': '0 8px 30px -12px rgba(99, 102, 241, 0.2)',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        ambientFloat: {
          '0%, 100%': { transform: 'translate3d(0, 0, 0) scale(1)' },
          '50%': { transform: 'translate3d(28px, -24px, 0) scale(1.08)' },
        },
        ambientDrift: {
          '0%, 100%': { transform: 'translate3d(0, 0, 0) scale(1)' },
          '50%': { transform: 'translate3d(-32px, 24px, 0) scale(0.94)' },
        },
        ambientGlow: {
          '0%, 100%': { opacity: '0.45', transform: 'scale(1)' },
          '50%': { opacity: '0.8', transform: 'scale(1.1)' },
        },
      },
      animation: {
        'fade-in': 'fadeIn 220ms ease-out both',
        'ambient-float': 'ambientFloat 16s ease-in-out infinite',
        'ambient-drift': 'ambientDrift 20s ease-in-out infinite',
        'ambient-glow': 'ambientGlow 12s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
