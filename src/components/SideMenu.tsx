import { useEffect, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { createPortal } from "react-dom";

/** A menu beside the button that opened it; it stays inside the window and outside scrolling lists. */
export default function SideMenu({ anchor, label, alignEnd, onClose, children }: {
  anchor: HTMLElement;
  label: string;
  /** Lines up with the right edge of the button. */
  alignEnd?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });

  // Every frame, because a question in the menu has another size, and cards
  // still slide to their place when the settings open beside them.
  useLayoutEffect(() => {
    let frame = 0;
    const follow = () => {
      const menu = box.current;
      if (!menu) return;
      if (!anchor.isConnected) return close.current();
      const button = anchor.getBoundingClientRect();
      const below = window.innerHeight - button.bottom - 8;
      const top = below >= menu.offsetHeight ? button.bottom + 4 : Math.max(8, button.top - menu.offsetHeight - 4);
      const left = alignEnd ? button.right - menu.offsetWidth : button.left;
      menu.style.top = `${top}px`;
      menu.style.left = `${Math.max(8, Math.min(left, window.innerWidth - menu.offsetWidth - 8))}px`;
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [anchor, alignEnd]);

  useLayoutEffect(() => {
    const menu = box.current!;
    if (!menu.contains(document.activeElement)) menu.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  });

  useEffect(() => {
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !anchor.contains(target)) close.current();
    };
    const hide = () => close.current();
    document.addEventListener("pointerdown", outside);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", hide);
    };
  }, [anchor]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      onClose();
      anchor.focus();
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...box.current!.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    const index = items.indexOf(document.activeElement as HTMLElement);
    items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  }

  return createPortal(<div ref={box} className="side-menu" role="group" aria-label={label} onKeyDown={onKeyDown}>{children}</div>, document.body);
}
