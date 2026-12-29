import type { Config } from 'tailwindcss';
export default {
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      colors: { brand: { DEFAULT: '#0a0a0a', accent: '#a07a4f', gold: '#c6a15b', soft: '#f6f1ea', cream: '#faf8f5' } },
      fontFamily: { sans: ['var(--font-sans)', 'system-ui', 'sans-serif'], display: ['var(--font-display)', 'system-ui', 'sans-serif'] },
      keyframes: {
        fadeUp: { '0%': { opacity: '0', transform: 'translateY(24px)' }, '100%': { opacity: '1', transform: 'none' } },
        fadeIn: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        pop: { '0%': { transform: 'scale(1)' }, '50%': { transform: 'scale(1.35)' }, '100%': { transform: 'scale(1)' } },
        toast: { '0%': { opacity: '0', transform: 'translate(-50%, 20px)' }, '100%': { opacity: '1', transform: 'translate(-50%, 0)' } },
        gradient: { '0%,100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
      },
      animation: {
        'fade-up': 'fadeUp .7s cubic-bezier(.2,.7,.2,1) backwards', 'fade-in': 'fadeIn .5s ease both',
        pop: 'pop .4s ease', toast: 'toast .3s ease both',
        gradient: 'gradient 8s ease infinite',
      },
    },
  },
  // hover: styles only on devices with a real pointer, so taps on phones and tablets don't leave cards/buttons stuck mid-hover.
  future: { hoverOnlyWhenSupported: true },
  plugins: [],
} satisfies Config;
