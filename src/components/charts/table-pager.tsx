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

const PAGE_SIZES = [10, 15, 20, 50, 100];

export default function TablePager({ page, pageCount, start, end, total, pageSize, onPageSizeChange, onChange }: TablePagerProps) {
  if (!total) return null;
  return (
    <div className="bi-pager">
      <span>{start + 1}–{end} of {total}</span>
      {onPageSizeChange && (
        <label className="bi-pager-size">
          rows
          <select
            value={PAGE_SIZES.includes(pageSize) ? pageSize : 50}
            onChange={(event) => onPageSizeChange(Number(event.currentTarget.value))}
          >
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
      )}
      <div className="bi-pager-actions">
        <button type="button" disabled={page === 0} onClick={() => onChange(page - 1)}>‹ Prev</button>
        <span>{page + 1} / {pageCount}</span>
        <button type="button" disabled={page >= pageCount - 1} onClick={() => onChange(page + 1)}>Next ›</button>
      </div>
    </div>
  );
}
