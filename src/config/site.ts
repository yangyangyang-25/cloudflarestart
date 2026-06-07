export const siteConfig = {
  name: "CloudflareStart",
  title: "CloudflareStart",
  description:
    "Beginner-friendly Cloudflare Pages, DNS, caching, and Workers guides for static site owners.",
  repo: "cloudflarestart",
  basePath: "/cloudflarestart",
  siteUrl: "https://yangyangyang-25.github.io",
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
