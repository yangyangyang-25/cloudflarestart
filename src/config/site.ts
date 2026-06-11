export const siteConfig = {
  name: "CloudflareStart",
  title: "CloudflareStart",
  description:
    "Beginner-friendly Cloudflare Pages, DNS, caching, and Workers guides for static site owners.",
  repo: "cloudflarestart",
  author: "Jun Yang",
  repositoryUrl: "https://github.com/yangyangyang-25/cloudflarestart",
  issuesUrl: "https://github.com/yangyangyang-25/cloudflarestart/issues",
  lastPolicyUpdate: "2026-06-11",
  basePath: "",
  siteUrl: "https://cloudflarestart.pages.dev",
  nav: [
    { href: "/", label: "Home" },
    { href: "/blog/", label: "Blog" },
    { href: "/about/", label: "About" }
  ],
  categories: [
    "Cloudflare Pages",
    "Workers Basics",
    "DNS and Domains",
    "Caching",
    "Security Headers"
] as const
};

export type SiteCategory = (typeof siteConfig.categories)[number];
