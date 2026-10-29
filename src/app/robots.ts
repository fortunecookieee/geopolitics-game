import type { MetadataRoute } from "next";

// Search engines may index the landing page only. /games/ (every game and its victory page) and /api are off limits:
// a game's link is its privacy, so it must not be crawled. (Anyone with a link can still open it.)
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/games/", "/games"] } };
}
