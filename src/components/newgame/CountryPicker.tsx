"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { ALL_CONTINENTS, continentsOf, filterCountries, nationsText, populationText, type CountryChoice } from "@/lib/newGame";
import { cn } from "cn";
import { Flag } from "./Flag";

/**
 * The searchable country list (DESIGN.md 9.14). A listbox: Tab enters it once, the arrow keys move between rows,
 * Home and End jump, Enter or Space chooses. Rows are at least 44px tall. The continent choices wrap onto more lines
 * on a narrow phone, so the page never scrolls sideways. The chosen country stays in the list even when the filter
 * would hide it (marked OUTSIDE FILTER).
 */
export function CountryPicker({
  countries,
  selected,
  onSelect,
  disabled,
}: {
  countries: readonly CountryChoice[];
  selected: string | null;
  onSelect: (code: string) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [continent, setContinent] = useState(ALL_CONTINENTS);
  const [focusCode, setFocusCode] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const continents = useMemo(() => continentsOf(countries), [countries]);
  const { rows, matches } = useMemo(() => filterCountries(countries, query, continent, selected), [countries, query, continent, selected]);

  // Tab lands on the chosen row, else the one last focused, else the first.
  const tabStop = rows.find((r) => r.country.code === focusCode) ?? rows.find((r) => r.country.code === selected) ?? rows[0];

  function focusRow(code: string) {
    setFocusCode(code);
    listRef.current?.querySelector<HTMLElement>(`[data-code="${code}"]`)?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>, index: number) {
    if (disabled) return;
    const code = rows[index].country.code;
    const go = (to: number) => {
      event.preventDefault();
      focusRow(rows[Math.max(0, Math.min(rows.length - 1, to))].country.code);
    };
    if (event.key === "ArrowDown") go(index + 1);
    else if (event.key === "ArrowUp") go(index - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(rows.length - 1);
    else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(code);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="nation-search">Search nations</Label>
        <Input id="nation-search" type="search" autoComplete="off" placeholder="Type a country name" value={query} disabled={disabled} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <div role="group" aria-label="Continent" className="flex flex-wrap gap-2">
        {[ALL_CONTINENTS, ...continents].map((name) => (
          <TerminalChoice key={name} compact selected={continent === name} disabled={disabled} onClick={() => setContinent(name)}>
            {name}
          </TerminalChoice>
        ))}
      </div>

      <p role="status" aria-live="polite" data-testid="nation-count" className="t-micro font-mono uppercase tracking-[0.08em] text-text">
        {nationsText(matches)}
      </p>

      {rows.length === 0 ? (
        <p className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; No nations match. Clear the search or pick ALL.</p>
      ) : (
        <div
          ref={listRef}
          role="listbox"
          aria-label="Nations"
          aria-disabled={disabled || undefined}
          className="max-h-[22rem] overflow-y-auto overscroll-contain border border-line-strong bg-surface-1"
        >
          {rows.map(({ country, outsideFilter }, index) => {
            const isSelected = country.code === selected;
            return (
              <div
                key={country.code}
                id={`nation-${country.code}`}
                data-code={country.code}
                role="option"
                aria-selected={isSelected}
                aria-disabled={disabled || undefined}
                tabIndex={tabStop?.country.code === country.code ? 0 : -1}
                onClick={() => !disabled && onSelect(country.code)}
                onFocus={() => setFocusCode(country.code)}
                onKeyDown={(e) => onKeyDown(e, index)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 border-l-2 px-3 py-2 outline-none -outline-offset-2 focus-visible:outline-2 focus-visible:outline-grey hover:bg-surface-2",
                  isSelected ? "border-l-phosphor bg-surface-2" : "border-l-transparent",
                  disabled && "cursor-not-allowed opacity-60",
                )}
              >
                <Flag code={country.code} name={country.name} />
                <span className="min-w-0 grow">
                  <span className="block truncate font-mono text-sm uppercase tracking-[0.04em] text-text">{country.name}</span>
                  <span className="block truncate t-micro text-muted-foreground">
                    {country.continent} · {populationText(country.population)}
                    {outsideFilter ? " · OUTSIDE FILTER" : ""}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-sm tabular-nums text-text" aria-label={`${country.soldierValue} starting soldiers`}>
                  {country.soldierValue}
                  <span aria-hidden="true" className="t-micro ml-1 text-muted-foreground">SOLDIERS</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
