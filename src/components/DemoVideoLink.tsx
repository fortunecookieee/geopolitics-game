import { cn } from "cn";
import { DEMO_VIDEO_URL } from "@/lib/siteConfig";

/**
 * A "Demo video" link that opens in a new tab. It draws nothing at all while the address is empty or is not an https link
 * (`DEMO_VIDEO_URL` in src/lib/siteConfig.ts); the `url` prop is only there so a test can try both states.
 */
export function DemoVideoLink({ url = DEMO_VIDEO_URL, className }: { url?: string; className?: string }) {
  const href = url.trim();
  if (!/^https:\/\//i.test(href)) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label="Demo video (opens in a new tab)" className={cn(className)}>
      Demo video
    </a>
  );
}
