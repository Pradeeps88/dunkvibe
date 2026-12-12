import type { Config } from 'tailwindcss';
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { brand: { DEFAULT: '#0a0a0a', accent: '#a07a4f', gold: '#c6a15b', soft: '#f6f1ea', cream: '#faf8f5' } },
      fontFamily: { sans: ['var(--font-sans)', 'system-ui', 'sans-serif'], display: ['var(--font-display)', 'system-ui', 'sans-serif'] },
      keyframes: {
        fadeUp: { '0%': { opacity: '0', transform: 'translateY(24px)' }, '100%': { opacity: '1', transform: 'none' } },
        fadeIn: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        float: { '0%,100%': { transform: 'translateY(0) rotate(var(--r,0deg))' }, '50%': { transform: 'translateY(-18px) rotate(var(--r,0deg))' } },
        marquee: { '0%': { transform: 'translateX(0)' }, '100%': { transform: 'translateX(-50%)' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        pop: { '0%': { transform: 'scale(1)' }, '50%': { transform: 'scale(1.35)' }, '100%': { transform: 'scale(1)' } },
        slideIn: { '0%': { transform: 'translateX(100%)' }, '100%': { transform: 'none' } },
        toast: { '0%': { opacity: '0', transform: 'translate(-50%, 20px)' }, '100%': { opacity: '1', transform: 'translate(-50%, 0)' } },
        gradient: { '0%,100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
      },
      animation: {
        'fade-up': 'fadeUp .7s cubic-bezier(.2,.7,.2,1) backwards', 'fade-in': 'fadeIn .5s ease both',
        float: 'float 6s ease-in-out infinite', marquee: 'marquee 25s linear infinite',
        pop: 'pop .4s ease', 'slide-in': 'slideIn .3s cubic-bezier(.2,.7,.2,1)', toast: 'toast .3s ease both',
        gradient: 'gradient 8s ease infinite',
      },
    },
  },
  plugins: [],
} satisfies Config;
