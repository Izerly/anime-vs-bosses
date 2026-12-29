import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.animevsbosses.newyear",
  appName: "Anime vs BOSSES",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
  android: {
    backgroundColor: "#0b1230",
  },
};

export default config;
