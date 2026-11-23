import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Bak2Roots brand palette – earthy South African tones
        brand: {
          50: "#fef9f0",
          100: "#fdf0d5",
          200: "#faddaa",
          300: "#f6c46b",
          400: "#f2a73a",
          500: "#ee8e1a", // primary orange
          600: "#d97309",
          700: "#b55a07",
          800: "#8f450d",
          900: "#743a0f",
          950: "#3f1b04",
        },
        earth: {
          50: "#f9f5f0",
          100: "#f0e7d9",
          200: "#e1ccb2",
          300: "#cead84",
          400: "#b98c5a",
          500: "#a97440", // secondary brown
          600: "#9a6235",
          700: "#804f2c",
          800: "#6a4028",
          900: "#573626",
          950: "#2f1a12",
        },
        sage: {
          50: "#f4f7f0",
          100: "#e6eddc",
          200: "#ccdcbd",
          300: "#a8c495",
          400: "#83a96d",
          500: "#629050", // accent green
          600: "#4c7139",
          700: "#3d5a2e",
          800: "#334927",
          900: "#2b3d22",
          950: "#14200f",
        },
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui"],
        display: ["Poppins", "ui-sans-serif", "system-ui"],
      },
      borderRadius: {
        "4xl": "2rem",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 0.3s ease-out",
      },
    },
  },
  plugins: [],
};

export default config;
