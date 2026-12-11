import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#F6F1E8",
        panel: "#FFFCF7",
        line: "#E7DFD2",
        "line-strong": "#D8CDBC",
        ink: "#241F1A",
        "ink-2": "#5A5046",
        "ink-3": "#8C8175",
        coral: "#E2643F",
        "coral-soft": "#FBE6DE",
        violet: "#6A5AE0",
        "violet-soft": "#EDE9FC",
        teal: "#0F9384",
        "teal-soft": "#DDF3EE",
        amber: "#B47A0B",
        "amber-soft": "#FAEECF",
        blue: "#2F6C9E",
        "blue-soft": "#E3EEF7",
        red: "#C4392A",
        "red-soft": "#FBE3DF",
      },
      fontFamily: {
        jua: ["Jua", "Pretendard", "system-ui", "sans-serif"],
        sans: [
          "Pretendard",
          "-apple-system",
          "BlinkMacSystemFont",
          "Apple SD Gothic Neo",
          "Malgun Gothic",
          "system-ui",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 1px 2px rgba(60,44,28,.06), 0 8px 24px rgba(60,44,28,.06)",
        pop: "0 12px 40px rgba(50,36,22,.18)",
      },
    },
  },
  plugins: [],
};

export default config;
