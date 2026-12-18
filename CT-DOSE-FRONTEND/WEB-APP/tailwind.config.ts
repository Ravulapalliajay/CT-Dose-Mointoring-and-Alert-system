import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        hospital: {
          navy: "#0F2942",
          navyLight: "#163A5C",
          blue: "#1D6FA5",
          sky: "#E8F2FA",
          grey: "#F4F6F8",
          border: "#D8E0E8",
        },
      },
    },
  },
  plugins: [],
};

export default config;

