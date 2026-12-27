"use client";

import { MapPin, Search, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { useApp } from "@/components/providers/AppProviders";
import { imgUrl } from "@/lib/utils";
import type { PlaceType } from "@/lib/types";

interface Suggest {
  query: string;
  destinations: { slug: string; name: string; country: string; image: string | null }[];
  places: { slug: string; name: string; type: PlaceType; category: string; rating: number; destination: string; image: string | null }[];
}

export function HeaderSearch({ large = false, autoFocus = false, placeholder, initialQuery = "" }: {
  large?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  initialQuery?: string;
}) {
  const router = useRouter();
  const { t } = useApp();
  const listId = useId();
  const [q, setQ] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Suggest | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const query = q.trim();
  const expanded = open && query.length >= 2;

  useEffect(() => {
    if (!expanded || data?.query === query) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search/suggest?q=${encodeURIComponent(query)}`, { signal: ctrl.signal });
        if (response.ok) {
          const result = await response.json();
          if (!ctrl.signal.aborted) setData({ ...result, query });
        }
      } catch {
        // Full search stays available if suggestions are offline.
      }
    }, 140);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [expanded, query, data?.query]);

  const searchHref = `/search?q=${encodeURIComponent(query)}`;
  const matches = data?.query === query ? data : null;
  const items = [
    ...(matches?.destinations ?? []).map((d) => ({
      group: "nav.destinations", href: `/destinations/${d.slug}`, title: d.name, subtitle: d.country, image: d.image,
    })),
    ...(matches?.places ?? []).map((p) => ({
      group: "suggest.places", href: `/place/${p.slug}`, title: p.name, image: p.image,
      subtitle: `${t("suggest." + p.type)} · ${p.category} · ${p.destination} · ★ ${p.rating.toFixed(1)}`,
    })),
    { group: "", href: searchHref, title: t("suggest.smart", { query }), subtitle: t("suggest.hint"), image: null },
  ];
  const selected = items.findIndex((item) => item.href === active);
  const activeId = expanded && selected >= 0 ? `${listId}-${selected}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  function close() {
    setOpen(false);
    setActive(null);
  }

  function go(href: string) {
    close();
    router.push(href);
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") close();
    else if (e.key === "Enter" && query) {
      e.preventDefault();
      go(expanded && active ? active : searchHref);
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && query.length >= 2) {
      e.preventDefault();
      setOpen(true);
      const next = e.key === "ArrowDown" ? Math.min(items.length - 1, selected + 1) : selected - 1;
      setActive(items[next]?.href ?? null);
    }
  }

  return (
    <div className={`relative w-full ${large ? "" : "max-w-md"}`}>
      <div
        className={`flex items-center gap-2 rounded-full border border-line-strong bg-surface transition-shadow focus-within:border-brand-500 focus-within:shadow-[0_0_0_4px_color-mix(in_oklab,var(--color-brand-400)_22%,transparent)] ${
          large ? "px-5 py-3.5 shadow-lift" : "px-4 py-2"
        }`}
      >
        <Search className={`${large ? "size-5" : "size-4"} shrink-0 text-muted`} />
        <input
          value={q}
          autoFocus={autoFocus}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(null);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={close}
          onKeyDown={onKey}
          placeholder={placeholder || t("header.searchPlaceholder")}
          className={`min-w-0 w-full bg-transparent outline-none placeholder:text-muted ${large ? "text-lg" : "text-sm"}`}
          aria-label={t("suggest.label")}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={activeId}
        />
        {large && (
          <button type="button" onClick={() => query && go(searchHref)} className="btn btn-primary">
            <Sparkles className="size-4" /> {t("suggest.label")}
          </button>
        )}
      </div>
      {expanded && (
        <div id={listId} className="card absolute inset-x-0 top-[calc(100%+8px)] z-50 max-h-[min(60dvh,26rem)] overflow-auto p-2 animate-fade-up" role="listbox" aria-label={t("suggest.label")}>
          {items.map((item, i) => (
            <div key={item.href} role="presentation">
              {item.group && item.group !== items[i - 1]?.group && (
                <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{t(item.group)}</div>
              )}
              <button
                id={`${listId}-${i}`}
                type="button"
                role="option"
                aria-selected={selected === i}
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(item.href)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-surface-2 aria-selected:bg-surface-2"
              >
                <span className={`grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg ${item.group ? "bg-surface-2 text-muted" : "ai-gradient text-white"}`}>
                  {!item.group ? <Sparkles className="size-5" /> : item.image ? (
                    <img src={imgUrl(item.image, 330)!} alt="" className="size-full object-cover" />
                  ) : <MapPin className="size-5" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{item.title}</span>
                  <span className="block truncate text-xs text-muted">{item.subtitle}</span>
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
