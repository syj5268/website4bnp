/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        master: { DEFAULT: '#ef4444', light: '#fca5a5', bg: '#fef2f2' },
        sub1: { DEFAULT: '#3b82f6', light: '#93c5fd', bg: '#eff6ff' },
        sub2: { DEFAULT: '#10b981', light: '#6ee7b7', bg: '#f0fdf4' },
        sub3: { DEFAULT: '#f59e0b', light: '#fcd34d', bg: '#fffbeb' },
        sub4: { DEFAULT: '#8b5cf6', light: '#c4b5fd', bg: '#f5f3ff' },
      },
      keyframes: {
        'pulse-ring': {
          '0%': { transform: 'scale(0.9)', opacity: '0.7' },
          '50%': { transform: 'scale(1.1)', opacity: '0.3' },
          '100%': { transform: 'scale(0.9)', opacity: '0.7' },
        },
      },
      animation: {
        'pulse-ring': 'pulse-ring 1.5s ease-in-out infinite',
      },
    }
  },
  plugins: []
}
