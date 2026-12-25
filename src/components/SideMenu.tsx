import { useEffect, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { createPortal } from "react-dom";

/** A menu beside the button that opened it; it stays inside the window and outside scrolling lists. */
export default function SideMenu({ anchor, label, onClose, children }: { anchor: HTMLElement; label: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });

  // Runs after every render, because a question in the menu has another size.
  useLayoutEffect(() => {
    const [button, menu] = [anchor.getBoundingClientRect(), box.current!];
    const below = window.innerHeight - button.bottom - 8;
    const top = below >= menu.offsetHeight ? button.bottom + 4 : Math.max(8, button.top - menu.offsetHeight - 4);
    menu.style.top = `${top}px`;
    menu.style.left = `${Math.max(8, Math.min(button.left, window.innerWidth - menu.offsetWidth - 8))}px`;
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
