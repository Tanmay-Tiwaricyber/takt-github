"use client";

import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Globe, Search } from "lucide-react";

interface ExtractorEntry {
  name: string;
  description: string;
  domain: string;
}

interface FeaturedSite {
  name: string;
  domain: string;
  category: string;
  icon: React.ReactNode;
}

const FEATURED_SITES: FeaturedSite[] = [
  {
    name: "YouTube",
    domain: "youtube.com",
    category: "VIDEO / 4K",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z" />
      </svg>
    ),
  },
  {
    name: "Instagram",
    domain: "instagram.com",
    category: "REELS / STORIES",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="2">
        <rect x="2" y="2" width="20" height="20" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" className="fill-current stroke-none" />
      </svg>
    ),
  },
  {
    name: "TikTok",
    domain: "tiktok.com",
    category: "SHORT VIDEO",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.87a8.16 8.16 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.3z" />
      </svg>
    ),
  },
  {
    name: "X / Twitter",
    domain: "x.com",
    category: "SOCIAL",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
  {
    name: "Vimeo",
    domain: "vimeo.com",
    category: "4K / PRO",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M22.875 9.222c-.425 2.385-3.405 6.31-6.153 8.95-2.838 2.725-5.197 4.028-7.018 4.028-1.186 0-2.186-1.092-2.99-3.277-.544-1.99-1.089-3.98-1.633-5.97-.606-2.185-1.257-3.278-1.953-3.278-.152 0-.682.32-1.59.956L.5 9.39c1.001-.88 1.988-1.76 2.96-2.64 1.335-1.153 2.337-1.76 3.005-1.82 1.577-.152 2.548.926 2.912 3.232.393 2.489.666 4.036.818 4.642.455 2.063.955 3.094 1.501 3.094.424 0 1.061-.67 1.91-2.01.849-1.341 1.304-2.362 1.365-3.063.121-1.153-.333-1.73-1.365-1.73-.485 0-.985.107-1.501.32.997-3.265 2.902-4.852 5.713-4.761 2.086.06 3.071 1.411 2.956 4.561z" />
      </svg>
    ),
  },
  {
    name: "Twitch",
    domain: "twitch.tv",
    category: "VODS / CLIPS",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
      </svg>
    ),
  },
  {
    name: "Reddit",
    domain: "reddit.com",
    category: "POSTS / GIFS",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z" />
      </svg>
    ),
  },
  {
    name: "Facebook",
    domain: "facebook.com",
    category: "REELS / WATCH",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    ),
  },
  {
    name: "SoundCloud",
    domain: "soundcloud.com",
    category: "AUDIO",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M1.175 12.225c-.051 0-.094.046-.101.1l-.233 2.154.233 2.105c.007.058.05.098.101.098.05 0 .09-.04.099-.098l.255-2.105-.27-2.154c0-.057-.045-.1-.09-.1m1.15-.603c-.058 0-.105.05-.113.112l-.21 2.757.21 2.707c.008.062.055.112.113.112.058 0 .105-.05.112-.112l.237-2.707-.237-2.757c-.007-.062-.054-.112-.112-.112m18.51 1.454c-.363 0-.707.075-1.022.208-.21-2.387-2.212-4.26-4.653-4.26-.599 0-1.171.117-1.698.327-.2.08-.254.162-.254.324v7.638c0 .167.131.304.298.316h7.329c1.556 0 2.818-1.262 2.818-2.818 0-1.557-1.262-2.735-2.818-2.735z" />
      </svg>
    ),
  },
  {
    name: "Dailymotion",
    domain: "dailymotion.com",
    category: "VIDEO",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M13.6 0v8.5c-.9-1.2-2.2-1.8-3.8-1.8-3.1 0-5.4 2.5-5.4 5.9 0 3.4 2.3 5.9 5.4 5.9 1.7 0 3-.7 3.8-2v1.7h4.2V0h-4.2zm-2.4 15.2c-1.5 0-2.6-1.1-2.6-2.6 0-1.6 1.1-2.7 2.6-2.7 1.5 0 2.6 1.1 2.6 2.7 0 1.5-1.1 2.6-2.6 2.6z" />
      </svg>
    ),
  },
  {
    name: "Bilibili",
    domain: "bilibili.com",
    category: "HD / ANIME",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M17.813 4.653h.854c1.51.054 2.769.578 3.773 1.574 1.004.995 1.524 2.249 1.56 3.76v7.36c-.036 1.51-.556 2.769-1.56 3.773s-2.262 1.524-3.773 1.56H5.333c-1.51-.036-2.769-.556-3.773-1.56S.036 18.858 0 17.347v-7.36c.036-1.511.556-2.765 1.56-3.76 1.004-.996 2.262-1.52 3.773-1.574h.774l-1.174-1.12a1.234 1.234 0 0 1-.373-.906c0-.356.124-.658.373-.907l.027-.027c.267-.249.573-.373.92-.373.347 0 .653.124.92.373L9.653 4.44c.071.071.134.142.187.213h4.267a.836.836 0 0 1 .16-.213l2.853-2.747c.267-.249.573-.373.92-.373.347 0 .662.151.929.4.267.249.391.551.391.907 0 .355-.124.657-.373.906zM5.333 7.24c-.746.018-1.373.276-1.88.773-.506.498-.769 1.13-.786 1.894v7.52c.017.764.28 1.395.786 1.893.507.498 1.134.756 1.88.773h13.334c.746-.017 1.373-.275 1.88-.773.506-.498.769-1.129.786-1.893v-7.52c-.017-.765-.28-1.396-.786-1.894-.507-.497-1.134-.755-1.88-.773zM8 11.107c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c0-.373.129-.689.386-.947.258-.257.574-.386.947-.386zm8 0c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373z" />
      </svg>
    ),
  },
  {
    name: "LinkedIn",
    domain: "linkedin.com",
    category: "VIDEO",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    ),
  },
  {
    name: "Pinterest",
    domain: "pinterest.com",
    category: "PINS / VIDEO",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.72-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.6 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.41 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.099.12.112.225.085.345-.09.375-.293 1.199-.334 1.363-.053.225-.172.271-.401.165-1.495-.69-2.433-2.878-2.433-4.646 0-3.776 2.748-7.252 7.92-7.252 4.158 0 7.392 2.967 7.392 6.923 0 4.135-2.607 7.462-6.233 7.462-1.214 0-2.354-.629-2.758-1.379l-.749 2.848c-.269 1.045-1.004 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.607 0 11.985-5.365 11.985-11.987C23.97 5.39 18.592.026 11.985.026L12.017 0z" />
      </svg>
    ),
  },
  {
    name: "Bandcamp",
    domain: "bandcamp.com",
    category: "FLAC / AUDIO",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
        <path d="M0 18.75l7.437-13.5H24l-7.438 13.5H0z" />
      </svg>
    ),
  },
  {
    name: "xHamster / Mirrors",
    domain: "xhaccess.com",
    category: "4K / HLS",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="2">
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <polygon points="10,8 16,12 10,16" className="fill-current stroke-none" />
      </svg>
    ),
  },
  {
    name: "HTML5 / HLS / MP4",
    domain: "generic",
    category: "ANY WEBSITE",
    icon: <Globe className="h-4 w-4" />,
  },
];

interface SupportedSitesProps {
  apiBase: string;
}

export function SupportedSites({ apiBase }: SupportedSitesProps) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [total, setTotal] = useState<number>(1200);
  const [extractors, setExtractors] = useState<ExtractorEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(`${apiBase}/api/extractors?q=${encodeURIComponent(query)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active || !data) return;
          setTotal(data.total ?? 1200);
          setExtractors(Array.isArray(data.extractors) ? data.extractors : []);
        })
        .catch(() => {
          // ignore offline error
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [apiBase, query]);

  return (
    <section className="rounded-[22px] border border-white/[0.08] bg-[#141416]/88 backdrop-blur-xl overflow-hidden">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2B2B27] px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
          <h2 className="text-xs font-semibold uppercase tracking-widest text-[#F2F0EB]">
            Supported Websites &amp; Extractors
          </h2>
          <span className="font-mono-tech border border-[#2B2B27] bg-[#111110] px-2 py-0.5 text-[10px] text-[#FF4D00]">
            {total.toLocaleString()}+ PLATFORMS
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 border border-[#2B2B27] bg-[#111110] px-3 py-1 font-mono-tech text-[11px] uppercase tracking-wider text-[#9C9990] hover:border-[#FF4D00] hover:text-[#F2F0EB] transition-colors cursor-pointer"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Hide Full Directory
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Browse All {total.toLocaleString()}+ Sites
            </>
          )}
        </button>
      </div>

      {/* Featured Platforms Grid with Brand Icons */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-px bg-[#2B2B27]">
        {FEATURED_SITES.map((site) => (
          <button
            key={site.name}
            type="button"
            onClick={() => {
              setExpanded(true);
              setQuery(site.domain === "generic" ? "" : site.name.split(" ")[0]);
            }}
            className="group bg-[#141412] p-3 text-left transition-colors hover:bg-[#1E1E1B] cursor-pointer"
          >
            <div className="flex items-center justify-between text-[#9C9990] group-hover:text-[#FF4D00] transition-colors">
              {site.icon}
              <span className="font-mono-tech text-[9px] uppercase tracking-wider text-[#615F58]">
                {site.category}
              </span>
            </div>
            <div className="mt-2.5 text-xs font-medium text-[#F2F0EB] truncate">
              {site.name}
            </div>
            <div className="font-mono-tech text-[10px] text-[#615F58] truncate">
              {site.domain}
            </div>
          </button>
        ))}
      </div>

      {/* Expandable Searchable Directory */}
      {expanded && (
        <div className="animate-takt-enter border-t border-[#2B2B27] bg-[#141412] p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="relative flex-1 max-w-md flex items-center border border-[#2B2B27] bg-[#111110] focus-within:border-[#FF4D00]">
              <Search className="ml-3 h-3.5 w-3.5 text-[#615F58] shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any website or extractor (e.g. twitch, bilibili, vimeo, kick)..."
                className="w-full bg-transparent px-2.5 py-1.5 text-xs text-[#F2F0EB] placeholder:text-[#615F58] focus:outline-none"
              />
            </div>
            <div className="font-mono-tech text-[11px] text-[#9C9990]">
              {loading
                ? "INDEXING..."
                : `SHOWING ${extractors.length} OF ${total.toLocaleString()} EXTRACTORS`}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 max-h-[300px] overflow-y-auto pr-1">
            {extractors.map((ext) => (
              <div
                key={ext.name}
                className="flex items-center gap-2.5 border border-[#2B2B27] bg-[#181816] px-2.5 py-2 hover:border-[#3D3D37] transition-colors"
              >
                {ext.domain ? (
                  <img
                    src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(
                      ext.domain
                    )}&sz=32`}
                    alt=""
                    className="h-4 w-4 shrink-0 rounded-[2px] bg-[#111110]"
                    loading="lazy"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = "none";
                    }}
                  />
                ) : (
                  <Globe className="h-4 w-4 shrink-0 text-[#615F58]" />
                )}
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#F2F0EB] truncate">
                    {ext.name}
                  </div>
                  <div className="font-mono-tech text-[10px] text-[#615F58] truncate">
                    {ext.domain || ext.description}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
