import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { SITE_URL } from "@/lib/site";

const descriptions: Record<string, string> = {
  "/": "Discover public hackathons from multiple platforms in one searchable directory. Filter by deadline, platform, location, status, and theme.",
  "/hackathons": "Search and filter public hackathons by deadline, platform, location, status, and theme. Confirm event details with the original organizer.",
  "/about": "Learn about HackRadar, a community-developed public directory for discovering hackathons and technical opportunities.",
  "/organizers": "Learn how HackRadar discovers public event listings and helps participants find hackathons.",
  "/transparency": "See how HackRadar discovers, normalizes, and presents public hackathon listing data.",
  "/impact": "Explore public HackRadar project activity and community contribution information.",
  "/roadmap": "Explore the HackRadar project roadmap and planned improvements.",
  "/governance": "Read about HackRadar's community governance and contribution practices.",
  "/docs": "Read documentation for using and contributing to HackRadar.",
  "/join": "Apply to contribute to HackRadar across engineering, design, documentation, testing, data, and community work.",
  "/contributors": "Meet people contributing to the open HackRadar project.",
  "/leaderboard": "See the public HackRadar Fellowship contribution leaderboard.",
  "/submit": "Learn how to share a missing public hackathon listing or source with the HackRadar project.",
  "/api": "Learn about the public HackRadar API and its hackathon discovery data.",
  "/faq": "Answers about finding public hackathons, checking event details, and contributing to HackRadar.",
  "/privacy": "How HackRadar handles contributor applications, operational data, cookies, third-party services, and privacy requests.",
  "/terms": "Terms for using HackRadar’s public hackathon directory, listings, and third-party links.",
};
const titles: Record<string, string> = {
  "/hackathons": "Find Hackathons | Search and Filter | HackRadar",
  "/about": "About HackRadar | Hackathon Discovery",
  "/organizers": "For Hackathon Organizers | HackRadar",
  "/transparency": "How HackRadar Works | Data Transparency",
  "/impact": "Project Activity | HackRadar",
  "/roadmap": "HackRadar Roadmap",
  "/governance": "HackRadar Governance and Contributions",
  "/docs": "HackRadar Documentation",
  "/join": "Contribute to HackRadar | Join the Project",
  "/contributors": "HackRadar Contributors",
  "/leaderboard": "HackRadar Fellowship Leaderboard",
  "/submit": "Suggest a Hackathon Listing | HackRadar",
  "/api": "HackRadar Public API Documentation",
  "/faq": "HackRadar FAQ | Hackathon Discovery",
  "/privacy": "Privacy Policy | HackRadar",
  "/terms": "Terms of Service | HackRadar",
};
const filterTitles: Record<string, string> = {
  ai: "AI Hackathons | HackRadar",
  web3: "Web3 Hackathons | HackRadar",
  online: "Online Hackathons | HackRadar",
  india: "Hackathons in India | HackRadar",
  "closing-soon": "Closing Soon Hackathons | HackRadar",
};
const filterDescriptions: Record<string, string> = {
  ai: "Browse AI hackathons focused on artificial intelligence and related themes. Check each organizer page for current dates and eligibility.",
  web3: "Browse hackathons focused on Web3 and blockchain themes. Check each organizer page for current dates and eligibility.",
  online: "Browse online hackathons you can join remotely. Check each organizer page for current dates and eligibility.",
  india: "Browse public hackathon listings tagged for India. Check each organizer page for current dates, location, and eligibility.",
  "closing-soon": "Browse hackathons with upcoming deadlines. Confirm the current deadline on the organizer’s original page.",
};

function upsertMeta(attribute: "name" | "property", key: string, content: string): void {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.append(element);
  }
  element.content = content;
}

function readableSlug(slug: string): string {
  const knownTerms: Record<string, string> = { ai: "AI", api: "API", mlh: "MLH", web3: "Web3" };
  return slug.split("-").filter(Boolean).map((word) => knownTerms[word.toLowerCase()] || word[0]?.toUpperCase() + word.slice(1)).join(" ");
}

export default function RouteMetadata() {
  const { pathname } = useLocation();

  useEffect(() => {
    const path = pathname.replace(/\/$/, "") || "/";
    const hackathonMatch = path.match(/^\/h\/([^/]+)$/);
    const seoMatch = path.match(/^\/hackathons\/([^/]+)$/);
    const title = hackathonMatch
      ? `${readableSlug(decodeURIComponent(hackathonMatch[1]))} | HackRadar`
      : seoMatch
      ? filterTitles[seoMatch[1].toLowerCase()] || `${readableSlug(decodeURIComponent(seoMatch[1]))} Hackathons | HackRadar`
        : path === "/"
          ? "HackRadar | Find Hackathons Before They Close"
          : titles[path] || `${readableSlug(path.split("/").pop() || "") || "HackRadar"} | HackRadar`;
    const description = descriptions[path] || (hackathonMatch
      ? `View event information and the original listing for ${readableSlug(decodeURIComponent(hackathonMatch[1]))}.`
      : seoMatch
        ? filterDescriptions[seoMatch[1].toLowerCase()] || `Browse ${readableSlug(decodeURIComponent(seoMatch[1]))} hackathons on HackRadar. Check each organizer page for current dates and eligibility.`
        : "Find hackathons from major event platforms in one searchable directory.");
    const knownFilter = seoMatch ? Object.prototype.hasOwnProperty.call(filterTitles, seoMatch[1].toLowerCase()) : false;
    const knownPath = path !== "/404" && (path === "/" || path === "/hackathons" || Boolean(hackathonMatch) || knownFilter || (!seoMatch && Object.prototype.hasOwnProperty.call(descriptions, path)));
    const canonical = `${SITE_URL}${path}`;

    document.title = title;
    upsertMeta("name", "description", description);
    upsertMeta("property", "og:title", title);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:url", canonical);
    upsertMeta("property", "og:image", `${SITE_URL}/og-hackradar.jpg`);
    upsertMeta("property", "og:image:alt", "HackRadar — Find hackathons before they close.");
    upsertMeta("name", "twitter:title", title);
    upsertMeta("name", "twitter:description", description);
    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:image", `${SITE_URL}/og-hackradar.jpg`);
    upsertMeta("name", "twitter:image:alt", "HackRadar — Find hackathons before they close.");
    upsertMeta("name", "robots", knownPath ? "index,follow" : "noindex,follow");

    let canonicalLink = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement("link");
      canonicalLink.rel = "canonical";
      document.head.append(canonicalLink);
    }
    canonicalLink.href = canonical;
  }, [pathname]);

  return null;
}
