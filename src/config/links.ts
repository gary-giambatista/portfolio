/**
 * Every outbound or volatile link in one place. The Android build link changes with each Expo build,
 * so update ANDROID_BUILD here and nowhere else.
 */
export const EMAIL = "gary.giambatista@gmail.com";
export const RESUME = "/gary-giambatista-resume-public.pdf";
/** The site's own commit history, linked from the footer's "Updated" date. */
export const SITE_HISTORY = "https://github.com/gary-giambatista/portfolio/commits/main/";

export const TESTFLIGHT = "https://testflight.apple.com/join/y8edJzEH";
/** Kanji Kaku's app tour: every screen, captioned, as a public Claude artifact. */
export const KANJI_TOUR = "https://claude.ai/artifact/6bN2Zf6twycFTBK7GypbUd";
export const ANDROID_BUILD = "https://expo.dev/artifacts/eas/Tusyb1SBZ_gXOiQQ_lSf21voUCYyIQZQ5QtAUowGsC4.apk";

export const SOCIAL = {
  github: { href: "https://github.com/gary-giambatista", handle: "@gary-giambatista" },
  linkedin: { href: "https://www.linkedin.com/in/gary-giambatista/", handle: "in/gary-giambatista" },
  instagram: { href: "https://www.instagram.com/garygiambatista/", handle: "@garygiambatista" },
} as const;

export const PROJECTS = {
  youfilterSite: "https://youfilter.vercel.app/",
  /** The Chrome Web Store listing. Unlisted, so it is only reachable from this link. */
  youfilterStore: "https://chromewebstore.google.com/detail/youfilterai-youtube-video/mamggaghekomeoimnhbmmhjefilgekjo",
  spacedCardsSite: "https://spaced-cards-azure.vercel.app/",
  spacedCardsSource: "https://github.com/gary-giambatista/spaced-cards",
  katacardSite: "https://katacard.vercel.app/",
  katacardSource: "https://github.com/gary-giambatista/katacard",
} as const;

/** Internal routes, so a URL change is one edit. */
export const ROUTES = {
  home: "/",
  contact: "/#contact",
  about: "/about/",
  blog: "/blog/",
  howItsBuilt: "/blog/how-its-built/",
  /** The Kanji Kaku demo video, embedded in the job search post. */
  kanjiDemo: "/blog/looking-for-a-job-in-2026/#demo",
} as const;
