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
        hextech: {
          bg: "#091428",
          panel: "#0A1428",
          card: "#0F1D32",
          border: "#1E2D45",
          gold: "#C8AA6E",
          goldLight: "#F0E6D2",
          blue: "#0AC8B9",
          red: "#E84057",
        },
      },
    },
  },
  plugins: [],
};
export default config;

