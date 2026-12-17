/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: '#1c2a2a',
          soft: '#4a5a58',
          mute: '#7b8a87',
        },
        mist: '#f6f7f4',
        sage: {
          50: '#f0f7f5',
          100: '#dceee9',
          200: '#b9ddd4',
          300: '#8ac4b8',
          400: '#57a597',
          500: '#2f8a7c',
          600: '#1f6f64',
          700: '#195a52',
          800: '#164944',
          900: '#123c38',
        },
        sand: {
          50: '#fbf8f2',
          100: '#f5eee0',
          200: '#eadcc2',
          300: '#dcc39a',
        },
        coral: '#e07a5f',
      },
      fontFamily: {
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        display: ['"Fraunces"', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 8px 30px rgba(28, 42, 42, 0.07)',
        card: '0 1px 2px rgba(28, 42, 42, 0.04), 0 10px 30px rgba(28, 42, 42, 0.06)',
      },
    },
  },
  plugins: [],
};
