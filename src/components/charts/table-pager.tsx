import { useMemo, useEffect, useRef, useState } from "react";

interface TablePagerProps {
  page: number;
  pageCount: number;
  start: number;
  end: number;
  total: number;
  pageSize: number;
  onPageSizeChange?: (size: number) => void;
  onChange: (page: number) => void;
}

const PAGE_SIZES = [10, 15, 20, 25, 50, 100, 200];

export default function TablePager({ page, pageCount, start, end, total, pageSize, onPageSizeChange, onChange }: TablePagerProps) {
  const sizeOptions = useMemo(() => {
    const sizes = [...new Set([...PAGE_SIZES, pageSize])].sort((a, b) => a - b);
    const seen = new Set<string>();
    return sizes
      .map((size) => {
        const cap = Math.min(size, total);
        const label = cap === total ? `All (${total})` : `1–${cap}`;
        if (seen.has(label)) return null;
        seen.add(label);
        return { size, label };
      })
      .filter((opt): opt is { size: number; label: string } => opt !== null);
  }, [pageSize, total]);

  const currentCap = Math.min(pageSize, total);
  const rangeLabel = currentCap === total ? `All (${total})` : `${start + 1}–${end}`;

  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const handleSelect = (size: number) => {
    setOpen(false);
    onPageSizeChange?.(size);
  };

  if (!total) return null;

  return (
    <div className="bi-pager">
      <div className="bi-pager-info">
        {onPageSizeChange ? (
          <div className="bi-pager-dropdown" ref={ref}>
            <button
              type="button"
              className="bi-pager-dropdown-btn"
              aria-haspopup="listbox"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              title="Rows per page"
            >
              {rangeLabel} ▾
            </button>
            {open && (
              <ul className="bi-pager-dropdown-menu" role="listbox" aria-label="Rows per page">
                {sizeOptions.map((opt) => (
                  <li
                    key={opt.size}
                    role="option"
                    tabIndex={0}
                    aria-selected={Math.min(opt.size, total) === currentCap}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleSelect(opt.size); } }}
                    className={Math.min(opt.size, total) === currentCap ? "bi-pager-dropdown-item active" : "bi-pager-dropdown-item"}
                    onMouseDown={(e) => { e.preventDefault(); handleSelect(opt.size); }}
                  >
                    {opt.label}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <span>{start + 1}–{end}</span>
        )}
        <span className="bi-pager-total">of {total}</span>
      </div>
      {pageCount > 1 && (
        <div className="bi-pager-actions">
          <button type="button" disabled={page === 0} onClick={() => onChange(page - 1)}>‹ Prev</button>
          <span>{page + 1} / {pageCount}</span>
          <button type="button" disabled={page >= pageCount - 1} onClick={() => onChange(page + 1)}>Next ›</button>
        </div>
      )}
    </div>
  );
}
