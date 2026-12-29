import type { ReactNode } from "react";

function Icon({ children, size = 14 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function PlusIcon() {
  return (
    <Icon size={14}>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  );
}

export function SearchIcon() {
  return (
    <Icon size={14}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </Icon>
  );
}

export function ImageDownIcon() {
  return (
    <Icon size={14}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="m21 15-5-5L5 21" />
      <path d="M12 3v5M9.5 5.5 12 8l2.5-2.5" />
    </Icon>
  );
}

export function CodeIcon() {
  return (
    <Icon size={14}>
      <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />
    </Icon>
  );
}

export function ExportIcon() {
  return (
    <Icon size={14}>
      <path d="M12 15V3M8 7l4-4 4 4" />
      <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </Icon>
  );
}

export function ImportIcon() {
  return (
    <Icon size={14}>
      <path d="M12 3v12M8 11l4 4 4-4" />
      <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </Icon>
  );
}

export function CopyIcon() {
  return (
    <Icon size={14}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h8" />
    </Icon>
  );
}

export function HistoryIcon() {
  return (
    <Icon size={14}>
      <path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5" />
      <path d="M4 4v4.5h4.5M12 8v4l3 2" />
    </Icon>
  );
}

export function ConnectionIcon() {
  return (
    <Icon size={14}>
      <path d="M4 8h14M14 4l4 4-4 4" />
      <path d="M20 16H6M10 12l-4 4 4 4" />
    </Icon>
  );
}

export function BrandIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="2" y="15" width="4" height="7" rx="1" />
      <rect x="10" y="10" width="4" height="12" rx="1" />
      <rect x="18" y="4" width="4" height="18" rx="1" />
    </svg>
  );
}

export function RefreshIcon() {
  return (
    <Icon size={14}>
      <path d="M20 11a8 8 0 1 0-2.3 5.7" />
      <path d="M20 4v7h-7" />
    </Icon>
  );
}

export function ChevronRightIcon() {
  return (
    <Icon size={12}>
      <path d="m9 6 6 6-6 6" />
    </Icon>
  );
}

export function DashboardIcon() {
  return (
    <Icon size={14}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M9 9v11" />
    </Icon>
  );
}

export function ChevronDownIcon() {
  return (
    <Icon size={12}>
      <path d="m6 9 6 6 6-6" />
    </Icon>
  );
}

export function SidebarIcon() {
  return (
    <Icon size={16}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </Icon>
  );
}

export function MoreVertical() {
  return (
    <Icon>
      <circle cx="12" cy="5" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="19" r="1" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function PencilIcon() {
  return (
    <Icon>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </Icon>
  );
}

export function TrashIcon() {
  return (
    <Icon>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6M14 11v6" />
    </Icon>
  );
}

export function FolderPlusIcon() {
  return (
    <Icon>
      <path d="M3 7h6l2 2h10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M12 12v5M9.5 14.5h5" />
    </Icon>
  );
}

export function DashboardPlusIcon() {
  return (
    <Icon>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M9 9v11" />
      <path d="M15 13v4M13 15h4" />
    </Icon>
  );
}

export function CalendarIcon() {
  return (
    <Icon size={13}>
      <path d="M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4" />
    </Icon>
  );
}

export function MetricIcon() {
  return (
    <Icon size={14}>
      <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6" />
    </Icon>
  );
}

export function FilterIcon() {
  return (
    <Icon size={14}>
      <path d="M4 6h16M7 12h10M10 18h4" />
    </Icon>
  );
}

export function CheckIcon() {
  return (
    <Icon size={12}>
      <path d="m5 12 5 5 9-10" />
    </Icon>
  );
}

export function ListIcon() {
  return (
    <Icon size={13}>
      <path d="m3 6 1.5 1.5L7 5M3 13l1.5 1.5L7 12M11 6h10M11 13h10M11 19h10" />
    </Icon>
  );
}

export function NumberIcon() {
  return (
    <Icon size={13}>
      <path d="M9 4 7 20M17 4l-2 16M4 9h16M4 15h16" />
    </Icon>
  );
}

export function FolderIcon() {
  return (
    <Icon size={14}>
      <path d="M3 7h6l2 2h10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
    </Icon>
  );
}

export function BackupIcon() {
  return (
    <Icon size={14}>
      <rect x="3" y="4" width="18" height="5" rx="1" />
      <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" />
    </Icon>
  );
}

export function CollapseIcon() {
  return (
    <Icon size={14}>
      <path d="m7 4 5 5 5-5M7 20l5-5 5 5" />
    </Icon>
  );
}

export function ExpandIcon() {
  return (
    <Icon size={14}>
      <path d="m7 9 5-5 5 5M7 15l5 5 5-5" />
    </Icon>
  );
}

export function InfoIcon() {
  return (
    <Icon size={16}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </Icon>
  );
}

export function AlertIcon() {
  return (
    <Icon size={16}>
      <path d="M12 4 2.8 19.5h18.4L12 4ZM12 10v4.5M12 17h.01" />
    </Icon>
  );
}
