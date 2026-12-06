export default function EmptyState({ label = "No data" }: { label?: string }) {
  return (
    <div className="bi-empty" role="status">
      <span className="bi-empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
        </svg>
      </span>
      <span className="bi-empty-text">{label}</span>
    </div>
  );
}
