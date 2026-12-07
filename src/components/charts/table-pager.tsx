interface TablePagerProps {
  page: number;
  pageCount: number;
  start: number;
  end: number;
  total: number;
  onChange: (page: number) => void;
}

export default function TablePager({ page, pageCount, start, end, total, onChange }: TablePagerProps) {
  if (!total) return null;
  return (
    <div className="bi-pager">
      <span>{start + 1}–{end} of {total}</span>
      <div className="bi-pager-actions">
        <button type="button" disabled={page === 0} onClick={() => onChange(page - 1)}>‹ Prev</button>
        <span>{page + 1} / {pageCount}</span>
        <button type="button" disabled={page >= pageCount - 1} onClick={() => onChange(page + 1)}>Next ›</button>
      </div>
    </div>
  );
}
