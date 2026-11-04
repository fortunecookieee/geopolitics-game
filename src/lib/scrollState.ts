// Is the page being scrolled right now? One passive scroll listener for the whole page, shared by the canvases that slow down while a
// visitor scrolls (the dither background and the hero globe), so scrolling gets the GPU and the main thread. It flips to "scrolling" on
// the first scroll event and back to "still" 150 ms after the last one, so subscribers hear about two changes per scroll, not one per event.
export const SCROLL_IDLE_MS = 150;

let scrolling = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let listening = false;
let subscribers: (() => void)[] = [];

function set(value: boolean) {
  if (scrolling === value) return;
  scrolling = value;
  subscribers.forEach((fn) => fn());
}

function onScroll() {
  set(true);
  clearTimeout(timer);
  timer = setTimeout(() => set(false), SCROLL_IDLE_MS);
}

export function isScrolling(): boolean {
  return scrolling;
}

/** Calls `fn` when the answer changes; returns the way to stop. The listener is added with the first subscriber and removed with the last. */
export function subscribeScrolling(fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  subscribers.push(fn);
  if (!listening) {
    listening = true;
    window.addEventListener("scroll", onScroll, { passive: true });
  }
  return () => {
    subscribers = subscribers.filter((x) => x !== fn);
    if (subscribers.length === 0 && listening) {
      listening = false;
      window.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
      scrolling = false;
    }
  };
}
