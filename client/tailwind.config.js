/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          bg: '#F7F9FC',
          surface: '#FFFFFF',
          primary: '#0F2C59',
          'primary-dark': '#091E3F',
          'primary-light': '#1B4380',
          accent: '#F26419',
          'accent-hover': '#D9530F',
          steel: '#64748B',
          text: '#0F172A',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
