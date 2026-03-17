import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-dm-sans)', '"DM Sans"', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        display: ['"Instrument Serif"', 'Georgia', 'serif'],
        mono: ['var(--font-jetbrains-mono)', '"JetBrains Mono"', 'monospace'],
      },
      colors: {
        dark: {
          // Backgrounds
          bg: '#0B1120',
          'bg-elevated': '#0F1729',
          'bg-card': '#111B2E',
          'bg-card-hover': '#152033',
          'bg-surface': '#162236',
          'bg-input': '#0D1526',
          'bg-sidebar': '#0B1120',

          // Borders
          border: 'rgba(255, 255, 255, 0.06)',
          'border-light': 'rgba(255, 255, 255, 0.04)',
          'border-strong': 'rgba(255, 255, 255, 0.10)',

          // Text
          text: '#E8ECF1',
          'text-secondary': '#8896AB',
          'text-muted': '#5A6A80',
          'text-dim': '#3D4F65',
        },
        teal: {
          DEFAULT: '#14B8A6',
          50: '#F0FDFA',
          100: '#CCFBF1',
          200: '#99F6E4',
          300: '#5EEAD4',
          400: '#2DD4BF',
          500: '#14B8A6',
          600: '#0D9488',
          700: '#0F766E',
          800: '#115E59',
          900: '#134E4A',
        },
        accent: {
          teal: '#14B8A6',
          'teal-light': '#2DD4BF',
          'teal-glow': 'rgba(20, 184, 166, 0.15)',
          cyan: '#22D3EE',
          green: '#10B981',
          red: '#EF4444',
          orange: '#F59E0B',
          purple: '#8B5CF6',
        },
        // Keep atlas namespace for backward compat during transition
        atlas: {
          navy: '#0B1120',
          wine: '#14B8A6',
          'wine-light': '#2DD4BF',
          gray: '#8896AB',
          'gray-warm': '#8896AB',
          'gray-cool': '#5A6A80',
          'gray-muted': '#3D4F65',
          white: '#E8ECF1',
          bg: '#0B1120',
          'bg-depth': '#0F1729',
          'bg-inset': '#111B2E',
          'bg-chat': '#0F1729',
          border: 'rgba(255, 255, 255, 0.06)',
          'border-light': 'rgba(255, 255, 255, 0.04)',
          'navy-soft': '#162236',
        },
      },
      boxShadow: {
        'card': '0 2px 8px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.04)',
        'card-hover': '0 4px 16px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(255, 255, 255, 0.06)',
        'card-active': '0 1px 2px rgba(0, 0, 0, 0.4), inset 0 1px 2px rgba(0, 0, 0, 0.2)',
        'glow-teal': '0 0 20px rgba(20, 184, 166, 0.15)',
        'glow-teal-sm': '0 0 10px rgba(20, 184, 166, 0.10)',
        'inset-dark': 'inset 0 2px 4px rgba(0, 0, 0, 0.3)',
        'bubble-out': '0 2px 8px rgba(20, 184, 166, 0.20)',
        'bubble-in': '0 2px 6px rgba(0, 0, 0, 0.25)',
        'header': '0 1px 0 rgba(255, 255, 255, 0.04), 0 4px 16px rgba(0, 0, 0, 0.3)',
        'modal': '0 20px 60px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.06)',
        'sidebar': '1px 0 0 rgba(255, 255, 255, 0.04)',
        // Legacy aliases
        'bento-rest': '0 2px 8px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.04)',
        'bento-hover': '0 4px 16px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(255, 255, 255, 0.06)',
        'bento-active': '0 1px 2px rgba(0, 0, 0, 0.4), inset 0 1px 2px rgba(0, 0, 0, 0.2)',
      },
      borderRadius: {
        'bento': '16px',
        'bento-sm': '12px',
        'bento-lg': '20px',
        'bento-xl': '24px',
        'xl': '12px',
        '2xl': '16px',
        '3xl': '24px',
      },
      backgroundImage: {
        'dark-gradient': 'linear-gradient(180deg, #0F1729 0%, #0B1120 100%)',
        'card-gradient': 'linear-gradient(145deg, rgba(22, 34, 54, 0.8) 0%, rgba(17, 27, 46, 0.6) 100%)',
        'teal-gradient': 'linear-gradient(135deg, #0D9488 0%, #14B8A6 50%, #2DD4BF 100%)',
        'sidebar-gradient': 'linear-gradient(180deg, #0D1526 0%, #0B1120 100%)',
      },
      animation: {
        'bento-in': 'bentoIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'slide-in-right': 'slideInRight 0.25s ease-out',
        'fade-in': 'fadeIn 0.3s ease-out',
        'scale-in': 'scaleIn 0.2s ease-out',
        'pulse-soft': 'pulseSoft 2s ease-in-out infinite',
        'glow': 'glowPulse 2s ease-in-out infinite',
      },
      keyframes: {
        bentoIn: {
          '0%': { opacity: '0', transform: 'translateY(12px) scale(0.97)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        slideInRight: {
          '0%': { transform: 'translateX(100%)' },
          '100%': { transform: 'translateX(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.6' },
        },
        glowPulse: {
          '0%, 100%': { boxShadow: '0 0 15px rgba(20, 184, 166, 0.10)' },
          '50%': { boxShadow: '0 0 25px rgba(20, 184, 166, 0.25)' },
        },
      },
      transitionTimingFunction: {
        'bento': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
