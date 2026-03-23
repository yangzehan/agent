import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./client/src/**/*.{ts,tsx}"],
  theme: {
    extend: {},
  },
  plugins: [],
};

export default config;
