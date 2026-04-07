/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,html}"],
  theme: {
    extend: {
      colors: {
        cream: {
          50: "#fdfbf7",
          100: "#faf6ee",
          200: "#f0e8db",
          300: "#e5d9c8",
          400: "#d4c4ae",
        },
        ink: {
          DEFAULT: "#3d3428",
          muted: "#6b5f52",
          faint: "#9a8f82",
        },
        sage: {
          DEFAULT: "#7d8f7a",
          dark: "#5f6d5c",
        },
        clay: {
          DEFAULT: "#c17f59",
          dark: "#a86b4a",
        },
      },
      fontFamily: {
        display: ['"Square Peg"', "cursive", "serif"],
        sans: ["DM Sans", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
