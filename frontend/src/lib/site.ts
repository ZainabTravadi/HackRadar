export const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined)
  ?.trim()
  .replace(/\/$/, "") || "https://hackradar-nine.vercel.app";
