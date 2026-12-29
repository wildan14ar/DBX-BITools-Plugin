import { useMemo } from "react";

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
  if (!total) return null;

  const sizeOptions = useMemo(() => {
    const sizes = [...new Set([...PAGE_SIZES, pageSize])].sort((a, b) => a - b);
    return sizes.map((size) => {
      const cap = Math.min(size, total);
      const label = cap === total ? `All (${total})` : `1–${cap}`;
      return { size, label };
    });
  }, [pageSize, total]);

  const currentCap = Math.min(pageSize, total);
  const rangeLabel = currentCap === total ? `All (${total})` : `${start + 1}–${end}`;

  return (
    <div className="bi-pager">
      <div className="bi-pager-info">
        {onPageSizeChange ? (
          <select
            className="bi-pager-range"
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.currentTarget.value))}
            title="Rows per page"
          >
            <option value={pageSize} hidden>{rangeLabel}</option>
            {sizeOptions.map((opt) => <option key={opt.size} value={opt.size}>{opt.label}</option>)}
          </select>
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
