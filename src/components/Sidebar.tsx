import { useEffect, useRef, useState } from "react";
import type { DragEvent, KeyboardEvent, ReactNode } from "react";
import type { Dashboard, Folder } from "../types";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ConnectionIcon,
  CopyIcon,
  DashboardIcon,
  DashboardPlusIcon,
  ExportIcon,
  FolderPlusIcon,
  HistoryIcon,
  ImportIcon,
  MetricIcon,
  MoreVertical,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "./icons";

interface SidebarProps {
  collapsed: boolean;
  autoRename: { kind: "folder" | "dashboard"; id: string; name: string } | null;
  folders: Folder[];
  dashboards: Dashboard[];
  activeDashboardId: string;
  draggedFolderId: string;
  draggedDashboardId: string;
  folderDropId: string;
  dashboardDropId: string;
  rootDrop: boolean;
  dropInside: boolean;
  collapsedFolderIds: string[];
  onExportDashboard: (dashboardId: string) => void;
  onExportAll: () => void;
  onDuplicateDashboard: (dashboardId: string) => void;
  historyOpen: boolean;
  onOpenHistory: () => void;
  metricsOpen: boolean;
  onOpenMetrics: () => void;
  onAddPanel: () => void;
  onImportBackup: (file: File) => Promise<void>;
  connectionsOpen: boolean;
  onOpenConnections: () => void;
  onSelectDashboard: (id: string) => void;
  onAddDashboard: (folderId?: string) => void;
  onAddFolder: (parentId?: string) => void;
  onRenameDashboard: (id: string, title: string) => void;
  onDeleteDashboard: (id: string) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
  onToggleFolder: (id: string) => void;
  onFolderDragStart: (event: DragEvent<HTMLElement>, id: string) => void;
  onFolderDragOver: (event: DragEvent<HTMLElement>, id: string) => void;
  onFolderDrop: (event: DragEvent<HTMLElement>, id: string) => void;
  onDashboardDragStart: (event: DragEvent<HTMLElement>, id: string) => void;
  onDashboardDragOver: (event: DragEvent<HTMLElement>, id: string) => void;
  onDashboardDrop: (event: DragEvent<HTMLElement>, id: string) => void;
  onRootDragOver: (event: DragEvent<HTMLElement>) => void;
  onRootDrop: (event: DragEvent<HTMLElement>) => void;
}

type MenuKey = `folder:${string}` | `dashboard:${string}`;

export default function Sidebar(props: SidebarProps) {
  const [menuId, setMenuId] = useState<MenuKey | null>(null);
  const [renameId, setRenameId] = useState<MenuKey | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmId, setConfirmId] = useState<MenuKey | null>(null);
  const [query, setQuery] = useState("");
  const [toolsOpen, setToolsOpen] = useState(false);
  const rootRef = useRef<HTMLElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function closeOnOutsideClick(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".side-menu") || target.closest(".side-more") || target.closest(".tools-menu") || target.closest(".tools-plus")) return;
      setMenuId(null);
      setConfirmId(null);
      setToolsOpen(false);
    }
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuId(null);
        setConfirmId(null);
        setToolsOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  useEffect(() => {
    if (!props.autoRename) return;
    setRenameId(`${props.autoRename.kind}:${props.autoRename.id}` as MenuKey);
    setRenameValue(props.autoRename.name);
    setMenuId(null);
    setConfirmId(null);
  }, [props.autoRename?.id, props.autoRename?.kind]);

  function startRename(key: MenuKey, value: string) {
    setRenameId(key);
    setRenameValue(value);
    setMenuId(null);
  }

  function commitRename() {
    if (!renameId) return;
    const value = renameValue.trim();
    if (value) {
      if (renameId.startsWith("folder:")) props.onRenameFolder(renameId.slice(7), value);
      else props.onRenameDashboard(renameId.slice(10), value);
    }
    setRenameId(null);
    setRenameValue("");
  }

  const q = query.trim().toLowerCase();
  function matches(text: string) {
    return !q || text.toLowerCase().includes(q);
  }
  function dashboardsFor(folderId: string, folderMatched: boolean) {
    return props.dashboards.filter((dashboard) =>
      dashboard.folderId === folderId && (folderMatched || matches(dashboard.title))
    );
  }
  function foldersFor(parentId: string, depth = 0): Folder[] {
    if (depth > 20) return [];
    return props.folders.filter((folder) =>
      folder.parentId === parentId &&
      (matches(folder.name) || foldersFor(folder.id, depth + 1).length > 0 || dashboardsFor(folder.id, false).length > 0)
    );
  }

  function isFolderActive(folderId: string): boolean {
    const stack = [folderId];
    const seen = new Set<string>();
    while (stack.length) {
      const current = stack.pop() as string;
      if (seen.has(current)) continue;
      seen.add(current);
      if (props.dashboards.some((dashboard) => dashboard.id === props.activeDashboardId && dashboard.folderId === current)) return true;
      for (const folder of props.folders) if (folder.parentId === current) stack.push(folder.id);
    }
    return false;
  }

  function renderMenuItem(dashboard: Dashboard, depth: number): ReactNode {
    const key: MenuKey = `dashboard:${dashboard.id}`;
    return (
      <div
        key={dashboard.id}
        className={[
          "dash-item",
          dashboard.id === props.activeDashboardId && "active",
          props.dashboardDropId === dashboard.id && (props.dropInside ? "drop" : "drop-before"),
        ].filter(Boolean).join(" ")}
        style={{ paddingLeft: 8 + depth * 14 }}
        role="button"
        tabIndex={0}
        draggable
        aria-label={`Dashboard ${dashboard.title}`}
        onClick={() => {
          if (!renameId) {
            setMenuId(null);
            setConfirmId(null);
            props.onSelectDashboard(dashboard.id);
          }
        }}
        onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            props.onSelectDashboard(dashboard.id);
          }
        }}
        onDragStart={(event) => { setMenuId(null); setConfirmId(null); props.onDashboardDragStart(event, dashboard.id); }}
        onDragEnd={() => setMenuId(null)}
        onDragOver={(event) => props.onDashboardDragOver(event, dashboard.id)}
        onDrop={(event) => props.onDashboardDrop(event, dashboard.id)}
      >
        <span className="dash-icon"><DashboardIcon /></span>
        {renameId === key ? (
          <input
            className="side-rename"
            autoFocus
            value={renameValue}
            onChange={(event) => setRenameValue(event.currentTarget.value)}
            onBlur={commitRename}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Enter") commitRename();
              if (event.key === "Escape") setRenameId(null);
            }}
          />
        ) : (
          <span className="dash-name" title={dashboard.title}>{dashboard.title}</span>
        )}
        <button
          type="button"
          className="side-more"
          aria-label="Dashboard options"
          onClick={(event) => { event.stopPropagation(); setMenuId(menuId === key ? null : key); setConfirmId(null); }}
        ><MoreVertical /></button>
        {menuId === key && (
          <div className="side-menu" onClick={(event) => event.stopPropagation()}>
            {confirmId === key ? (
              <>
                <span className="side-menu-text">Delete?</span>
                <button type="button" onClick={() => { props.onDeleteDashboard(dashboard.id); setMenuId(null); setConfirmId(null); }}><TrashIcon /> Yes</button>
                <button type="button" onClick={() => setConfirmId(null)}>Cancel</button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => startRename(key, dashboard.title)}><PencilIcon /> Rename</button>
                <button type="button" onClick={() => { props.onDuplicateDashboard(dashboard.id); setMenuId(null); }}><CopyIcon /> Duplicate</button>
                <button type="button" onClick={() => { props.onExportDashboard(dashboard.id); setMenuId(null); }}><ExportIcon /> Export</button>
                <button type="button" onClick={() => setConfirmId(key)}><TrashIcon /> Delete</button>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  function renderFolder(folder: Folder, depth: number): ReactNode {
    const key: MenuKey = `folder:${folder.id}`;
    const collapsed = props.collapsedFolderIds.includes(folder.id);
    const folderMatched = matches(folder.name);
    const items = dashboardsFor(folder.id, folderMatched);
    const children = foldersFor(folder.id);
    const visible = folderMatched || items.length > 0 || children.length > 0;
    if (!visible) return null;

    return (
      <div
        className={[
          "folder",
          props.folderDropId === folder.id && (props.dropInside ? "drop" : "drop-before"),
          isFolderActive(folder.id) && "active",
        ].filter(Boolean).join(" ")}
        key={folder.id}
        onDragOver={(event) => props.onFolderDragOver(event, folder.id)}
        onDrop={(event) => props.onFolderDrop(event, folder.id)}
      >
        <div
          className="folder-head"
          style={{ paddingLeft: 8 + depth * 14 }}
          draggable
          role="button"
          tabIndex={0}
          aria-label={`${collapsed ? "Expand" : "Collapse"} folder ${folder.name}`}
          onDragStart={(event) => { setMenuId(null); setConfirmId(null); props.onFolderDragStart(event, folder.id); }}
          onDragEnd={() => setMenuId(null)}
          onClick={() => { if (renameId !== key) props.onToggleFolder(folder.id); }}
          onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              props.onToggleFolder(folder.id);
            }
          }}
        >
          <span className="chev">{collapsed ? <ChevronRightIcon /> : <ChevronDownIcon />}</span>
          {renameId === key ? (
            <input
              className="side-rename"
              autoFocus
              value={renameValue}
              onChange={(event) => setRenameValue(event.currentTarget.value)}
              onBlur={commitRename}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Enter") commitRename();
                if (event.key === "Escape") setRenameId(null);
              }}
            />
          ) : (
            <span className="folder-name" title={folder.name}>{folder.name}</span>
          )}
          <button
            type="button"
            className="side-more"
            aria-label="Folder options"
            onClick={(event) => { event.stopPropagation(); setMenuId(menuId === key ? null : key); setConfirmId(null); }}
          ><MoreVertical /></button>
          {menuId === key && (
            <div className="side-menu" onClick={(event) => event.stopPropagation()}>
              {confirmId === key ? (
                <>
                  <span className="side-menu-text">Delete?</span>
                  <button type="button" onClick={() => { props.onDeleteFolder(folder.id); setMenuId(null); setConfirmId(null); }}><TrashIcon /> Yes</button>
                  <button type="button" onClick={() => setConfirmId(null)}>Cancel</button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => { props.onAddDashboard(folder.id); setMenuId(null); }}><DashboardPlusIcon /> New dashboard</button>
                  <button type="button" onClick={() => { props.onAddFolder(folder.id); setMenuId(null); }}><FolderPlusIcon /> New subfolder</button>
                  <button type="button" onClick={() => startRename(key, folder.name)}><PencilIcon /> Rename</button>
                  <button type="button" onClick={() => setConfirmId(key)}><TrashIcon /> Delete</button>
                </>
              )}
            </div>
          )}
        </div>
        {!collapsed && (
          <>
            {items.map((dashboard) => renderMenuItem(dashboard, depth + 1))}
            {children.map((child) => renderFolder(child, depth + 1))}
          </>
        )}
      </div>
    );
  }

  type RootNode =
    | { kind: "folder"; order: number; folder: Folder }
    | { kind: "dashboard"; order: number; dashboard: Dashboard };
  const rootNodes: RootNode[] = [
    ...foldersFor("").map((folder) => ({ kind: "folder" as const, order: folder.order, folder })),
    ...dashboardsFor("", false).map((dashboard) => ({ kind: "dashboard" as const, order: dashboard.order, dashboard })),
  ].sort((a, b) => a.order - b.order);

  return (
    <aside className={`sidebar${props.collapsed ? " collapsed" : ""}`} ref={rootRef}>
      <div className="sidebar-tools">
        <div className="search-box">
          <SearchIcon />
          <input
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder="Search dashboards"
            aria-label="Search dashboards"
          />
        </div>
        <button
          type="button"
          className="tools-plus"
          aria-label="Sidebar actions"
          aria-expanded={toolsOpen}
          onClick={() => setToolsOpen((value) => !value)}
        ><PlusIcon /></button>
        {toolsOpen && (
          <div className="tools-menu">
            <button type="button" onClick={() => { props.onAddPanel(); setToolsOpen(false); }}><PlusIcon /> New panel</button>
            <button type="button" onClick={() => { props.onAddDashboard(); setToolsOpen(false); }}><DashboardPlusIcon /> New dashboard</button>
            <button type="button" onClick={() => { props.onAddFolder(); setToolsOpen(false); }}><FolderPlusIcon /> New folder</button>
            <button type="button" onClick={() => { fileRef.current?.click(); setToolsOpen(false); }}><ImportIcon /> Import backup</button>
            <button type="button" disabled={!props.dashboards.length} onClick={() => { props.onExportAll(); setToolsOpen(false); }}><ExportIcon /> Back up all dashboards</button>
          </div>
        )}
      </div>

      <div
        className={["root-zone", props.rootDrop && "drop"].filter(Boolean).join(" ")}
        onDragOver={props.onRootDragOver}
        onDrop={props.onRootDrop}
      >
        {rootNodes.map((node) => node.kind === "folder"
          ? renderFolder(node.folder, 0)
          : renderMenuItem(node.dashboard, 0))}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) void props.onImportBackup(file);
          event.currentTarget.value = "";
        }}
      />
      <nav className="side-nav" aria-label="Workspace">
        <button
          type="button"
          className={props.connectionsOpen ? "active" : ""}
          aria-current={props.connectionsOpen ? "page" : undefined}
          onClick={props.onOpenConnections}
        ><ConnectionIcon /> Connections</button>
        <button
          type="button"
          className={props.metricsOpen ? "active" : ""}
          aria-current={props.metricsOpen ? "page" : undefined}
          onClick={props.onOpenMetrics}
        ><MetricIcon /> Metrics</button>
        <button
          type="button"
          className={props.historyOpen ? "active" : ""}
          aria-current={props.historyOpen ? "page" : undefined}
          onClick={props.onOpenHistory}
        ><HistoryIcon /> History</button>
      </nav>
    </aside>
  );
}
