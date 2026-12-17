/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eff4ff',
          100: '#dbe5fe',
          200: '#bfd3fe',
          300: '#93b5fd',
          400: '#608efa',
          500: '#3b6cf6',
          600: '#2250D6', // Omnilend IMS Admin primary blue accent
          700: '#1c3fad',
          800: '#1b368c',
          900: '#1b2f70',
          950: '#111c45',
        },
        sidebar: {
          bg: '#0F172A',
          hover: '#1E293B',
          active: '#2250D6',
          border: '#334155',
        }
      },
      fontFamily: {
        space: ['"Space Grotesk"', 'sans-serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
