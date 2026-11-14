import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { useEffect } from "react";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import appCss from "../styles.css?url";

const SPLASHES = [
  { width: 440, height: 956, ratio: 3 },
  { width: 402, height: 874, ratio: 3 },
  { width: 430, height: 932, ratio: 3 },
  { width: 428, height: 926, ratio: 3 },
  { width: 393, height: 852, ratio: 3 },
  { width: 390, height: 844, ratio: 3 },
  { width: 414, height: 896, ratio: 3 },
  { width: 414, height: 896, ratio: 2 },
  { width: 375, height: 812, ratio: 3 },
  { width: 375, height: 667, ratio: 2 },
];

function splashHref(width: number, height: number, ratio: number) {
  return `/splash/apple-${width * ratio}x${height * ratio}.png`;
}

const APP_NAME = "Woordpad";

function RegisterServiceWorker() {
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const urls = new Set(["/", "/favicon.svg"]);
    for (const script of document.scripts) {
      if (script.src) urls.add(script.src);
    }
    for (const link of document.querySelectorAll("link[rel='stylesheet']")) {
      if (link instanceof HTMLLinkElement && link.href) urls.add(link.href);
    }
    void navigator.serviceWorker.register("/sw.js").then(async (registration) => {
      await navigator.serviceWorker.ready;
      registration.active?.postMessage({ type: "cache-urls", urls: [...urls] });
    });
  }, []);
  return null;
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: APP_NAME },
      {
        name: "description",
        content: "Spell Afrikaans words by tracing a path through the letters.",
      },
      { name: "theme-color", content: "#17639A" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "icon", type: "image/png", sizes: "48x48", href: "/favicon-48.png" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
      ...SPLASHES.map((splash) => ({
        rel: "apple-touch-startup-image",
        href: splashHref(splash.width, splash.height, splash.ratio),
        media: `screen and (device-width: ${splash.width}px) and (device-height: ${splash.height}px) and (-webkit-device-pixel-ratio: ${splash.ratio}) and (orientation: portrait)`,
      })),
    ],
  }),
  component: () => (
    <html lang="af" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <RegisterServiceWorker />
        <PreviewHostBridge />
        <AuthProvider>
          <Outlet />
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  ),
});
