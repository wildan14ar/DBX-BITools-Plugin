import { useEffect, useRef, useState } from "react";
import type { DragEvent, KeyboardEvent, MouseEvent, ReactNode } from "react";
import { dashboardsInTree, sidebarTree } from "../lib/sidebar-tree";
import type { FolderNode } from "../lib/sidebar-tree";
import type { Dashboard, Folder } from "../types";
import {
  BackupIcon,
  ChevronRightIcon,
  CollapseIcon,
  ConnectionIcon,
  CopyIcon,
  DashboardIcon,
  DashboardPlusIcon,
  ExpandIcon,
  ExportIcon,
  FolderIcon,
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
import ConfirmDialog from "./ConfirmDialog";
import ResizablePane from "./ResizablePane";
import SideMenu from "./SideMenu";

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
  /** Also after a drag that ended nowhere. */
  onDragEnd: () => void;
}

type ItemKey = `folder:${string}` | `dashboard:${string}`;
type MenuKey = ItemKey | "new" | "backup";

/** A name with the searched part marked. */
function Name({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  return (
    <span className="side-name" title={text}>
      {at < 0 ? text : <>{text.slice(0, at)}<mark>{text.slice(at, at + query.length)}</mark>{text.slice(at + query.length)}</>}
    </span>
  );
}

export default function Sidebar(props: SidebarProps) {
  const [menu, setMenu] = useState<{ key: MenuKey; anchor: HTMLElement } | null>(null);
  const [deleting, setDeleting] = useState<ItemKey | null>(null);
  const [rename, setRename] = useState<{ key: ItemKey; value: string } | null>(null);
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!props.autoRename) return;
    const { kind, id, name } = props.autoRename;
    setRename({ key: `${kind}:${id}`, value: name });
    setMenu(null);
    // A new item must not stay hidden behind a search.
    setQuery("");
  }, [props.autoRename?.id, props.autoRename?.kind]);

  useEffect(() => {
    listRef.current?.querySelector(".dash-item.active")?.scrollIntoView({ block: "nearest" });
  }, [props.activeDashboardId]);

  const q = query.trim().toLowerCase();
  const tree = sidebarTree(props.folders, props.dashboards, q);
  const found = dashboardsInTree(tree);
  const allCollapsed = props.folders.length > 0 && props.folders.every((folder) => props.collapsedFolderIds.includes(folder.id));
  const pageOpen = props.connectionsOpen || props.metricsOpen || props.historyOpen;

  const closeMenu = () => setMenu(null);
  const toggleMenu = (key: MenuKey, anchor: HTMLElement) => setMenu(menu?.key === key ? null : { key, anchor });
  /** Runs a menu action and closes the menu. */
  const run = (action: () => void) => () => { closeMenu(); action(); };

  function toggleAll() {
    for (const folder of props.folders) {
      if (props.collapsedFolderIds.includes(folder.id) === allCollapsed) props.onToggleFolder(folder.id);
    }
  }

  function commitRename() {
    if (!rename) return;
    const value = rename.value.trim();
    const id = rename.key.slice(rename.key.indexOf(":") + 1);
    if (value && rename.key.startsWith("folder:")) props.onRenameFolder(id, value);
    else if (value) props.onRenameDashboard(id, value);
    setRename(null);
  }

  function nameOf(key: ItemKey, text: string) {
    if (rename?.key !== key) return <Name text={text} query={q} />;
    return (
      <input
        className="side-rename"
        aria-label="Name"
        autoFocus
        value={rename.value}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setRename({ key, value: event.currentTarget.value })}
        onBlur={commitRename}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") commitRename();
          if (event.key === "Escape") setRename(null);
        }}
      />
    );
  }

  const more = (key: ItemKey, label: string) => (
    <button
      type="button"
      className="side-more"
      aria-label={label}
      aria-expanded={menu?.key === key}
      onClick={(event) => { event.stopPropagation(); toggleMenu(key, event.currentTarget); }}
    ><MoreVertical /></button>
  );

  /** Mouse, keyboard and right-click of a row. */
  const row = (key: ItemKey, activate: () => void) => ({
    role: "button",
    tabIndex: 0,
    draggable: rename?.key !== key,
    onDragEnd: props.onDragEnd,
    onClick: () => { if (rename?.key !== key) { closeMenu(); activate(); } },
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === "F2") setRename({ key, value: event.currentTarget.dataset.name ?? "" });
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      activate();
    },
    onContextMenu: (event: MouseEvent<HTMLDivElement>) => {
      if (rename?.key === key) return;
      event.preventDefault();
      toggleMenu(key, event.currentTarget.querySelector<HTMLElement>(".side-more")!);
    },
  });

  function renderDashboard(dashboard: Dashboard): ReactNode {
    const key: ItemKey = `dashboard:${dashboard.id}`;
    const active = !pageOpen && dashboard.id === props.activeDashboardId;
    return (
      <div
        key={dashboard.id}
        {...row(key, () => props.onSelectDashboard(dashboard.id))}
        className={[
          "dash-item",
          active && "active",
          menu?.key === key && "menu-open",
          props.dashboardDropId === dashboard.id && (props.dropInside ? "drop-after" : "drop-before"),
        ].filter(Boolean).join(" ")}
        data-name={dashboard.title}
        aria-label={`Dashboard ${dashboard.title}`}
        aria-current={active ? "page" : undefined}
        onDragStart={(event) => { closeMenu(); props.onDashboardDragStart(event, dashboard.id); }}
        onDragOver={(event) => props.onDashboardDragOver(event, dashboard.id)}
        onDrop={(event) => props.onDashboardDrop(event, dashboard.id)}
      >
        <span className="side-icon"><DashboardIcon /></span>
        {nameOf(key, dashboard.title)}
        {more(key, `Options for ${dashboard.title}`)}
      </div>
    );
  }

  function renderFolder({ folder, dashboards, folders, count }: FolderNode): ReactNode {
    const key: ItemKey = `folder:${folder.id}`;
    // A search shows what it found, also in closed folders.
    const open = !!q || !props.collapsedFolderIds.includes(folder.id);
    const holdsActive = !open && !pageOpen && dashboardsInTree([{ kind: "folder", node: { folder, dashboards, folders, count } }]).some((item) => item.id === props.activeDashboardId);
    return (
      <div
        key={folder.id}
        className={["folder", props.folderDropId === folder.id && (props.dropInside ? "drop" : "drop-before")].filter(Boolean).join(" ")}
        onDragOver={(event) => props.onFolderDragOver(event, folder.id)}
        onDrop={(event) => props.onFolderDrop(event, folder.id)}
      >
        <div
          {...row(key, () => { if (!q) props.onToggleFolder(folder.id); })}
          className={["folder-head", holdsActive && "holds-active", menu?.key === key && "menu-open"].filter(Boolean).join(" ")}
          data-name={folder.name}
          aria-expanded={open}
          aria-label={`Folder ${folder.name}`}
          onDragStart={(event) => { closeMenu(); props.onFolderDragStart(event, folder.id); }}
        >
          <span className={`side-chev${open ? " open" : ""}`}><ChevronRightIcon /></span>
          <span className="side-icon"><FolderIcon /></span>
          {nameOf(key, folder.name)}
          <span className="side-count">{count}</span>
          {more(key, `Options for folder ${folder.name}`)}
        </div>
        {open && (
          <div className="folder-items">
            {dashboards.map(renderDashboard)}
            {folders.map(renderFolder)}
            {!count && !folders.length && <button type="button" className="side-empty-folder" onClick={() => props.onAddDashboard(folder.id)}>+ Add a dashboard</button>}
          </div>
        )}
      </div>
    );
  }

  function itemOf(key: ItemKey) {
    const id = key.slice(key.indexOf(":") + 1);
    const folder = key.startsWith("folder:") ? props.folders.find((item) => item.id === id) : undefined;
    const dashboard = folder ? undefined : props.dashboards.find((item) => item.id === id);
    return { id, folder, dashboard, name: folder?.name ?? dashboard?.title };
  }

  function deleteQuestion(key: ItemKey): ReactNode {
    const { id, folder, dashboard, name } = itemOf(key);
    if (name === undefined) return null;
    const panels = dashboard?.panels.length ?? 0;
    return (
      <ConfirmDialog
        title={`Delete ${folder ? "the folder" : "the dashboard"} “${name}”?`}
        onCancel={() => setDeleting(null)}
        onConfirm={() => { setDeleting(null); (folder ? props.onDeleteFolder : props.onDeleteDashboard)(id); }}
      >
        {folder
          ? "The dashboards in it are kept and move out of the folder."
          : panels
            ? `${panels === 1 ? "Its panel is" : `Its ${panels} panels are`} deleted too. You can bring the dashboard back from History.`
            : "It has no panels."}
      </ConfirmDialog>
    );
  }

  function menuItems(key: MenuKey): ReactNode {
    if (key === "new") {
      return (
        <>
          <button type="button" onClick={run(() => props.onAddDashboard())}><DashboardPlusIcon /> New dashboard</button>
          <button type="button" onClick={run(() => props.onAddFolder())}><FolderPlusIcon /> New folder</button>
          <button type="button" disabled={!props.activeDashboardId} onClick={run(props.onAddPanel)}><PlusIcon /> New panel in this dashboard</button>
          <button type="button" className="side-menu-split" onClick={run(() => fileRef.current?.click())}><ImportIcon /> Import a backup</button>
        </>
      );
    }
    if (key === "backup") {
      return (
        <>
          <button type="button" disabled={!props.dashboards.length} onClick={run(props.onExportAll)}><ExportIcon /> Back up all dashboards</button>
          <button type="button" onClick={run(() => fileRef.current?.click())}><ImportIcon /> Import a backup</button>
        </>
      );
    }
    const { id, folder, dashboard, name } = itemOf(key as ItemKey);
    if (name === undefined) return null;
    return (
      <>
        {folder && <button type="button" onClick={run(() => props.onAddDashboard(id))}><DashboardPlusIcon /> New dashboard</button>}
        {folder && <button type="button" onClick={run(() => props.onAddFolder(id))}><FolderPlusIcon /> New subfolder</button>}
        <button type="button" onClick={run(() => setRename({ key: key as ItemKey, value: name }))}><PencilIcon /> Rename</button>
        {dashboard && <button type="button" onClick={run(() => props.onDuplicateDashboard(id))}><CopyIcon /> Duplicate</button>}
        {dashboard && <button type="button" onClick={run(() => props.onExportDashboard(id))}><ExportIcon /> Export</button>}
        <button type="button" className="danger" onClick={run(() => setDeleting(key as ItemKey))}><TrashIcon /> Delete</button>
      </>
    );
  }

  const pages = [
    { name: "Connections", icon: <ConnectionIcon />, open: props.connectionsOpen, onOpen: props.onOpenConnections },
    { name: "Metrics", icon: <MetricIcon />, open: props.metricsOpen, onOpen: props.onOpenMetrics },
    { name: "History", icon: <HistoryIcon />, open: props.historyOpen, onOpen: props.onOpenHistory },
  ];

  return (
    <ResizablePane label="sidebar" side="left" storageKey="bitools:sidebar-width" defaultWidth={256} minWidth={200} limit={440} collapsed={props.collapsed}>
      <aside className="sidebar" aria-label="Dashboards">
        <div className="side-head">
          <h2>Dashboards</h2>
          <span className="side-total">{props.dashboards.length}</span>
          {props.folders.length > 0 && (
            <button type="button" className="icon-btn" disabled={!!q} aria-label={allCollapsed ? "Expand all folders" : "Collapse all folders"} title={allCollapsed ? "Expand all folders" : "Collapse all folders"} onClick={toggleAll}>
              {allCollapsed ? <ExpandIcon /> : <CollapseIcon />}
            </button>
          )}
          <button type="button" className="side-new" aria-label="New" title="New dashboard, folder or panel, or import a backup" aria-expanded={menu?.key === "new"} onClick={(event) => toggleMenu("new", event.currentTarget)}><PlusIcon /></button>
        </div>

        <div className="side-search">
          <SearchIcon />
          <input
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setQuery("");
              if (event.key === "Enter" && q && found[0]) props.onSelectDashboard(found[0].id);
            }}
            placeholder="Search"
            aria-label="Search dashboards"
          />
          {query && <button type="button" aria-label="Clear search" title="Clear" onClick={() => setQuery("")}>×</button>}
        </div>

        <div
          ref={listRef}
          className={["side-list", props.rootDrop && "drop"].filter(Boolean).join(" ")}
          onDragOver={props.onRootDragOver}
          onDrop={props.onRootDrop}
        >
          {tree.map((item) => (item.kind === "folder" ? renderFolder(item.node) : renderDashboard(item.dashboard)))}
          {!tree.length && (
            <p className="side-none">{q ? `Nothing found for “${query.trim()}”.` : "No dashboards yet. Create one with +."}</p>
          )}
        </div>

        <nav className="side-nav" aria-label="Workspace">
          {pages.map((page) => (
            <button key={page.name} type="button" className={page.open ? "active" : ""} aria-current={page.open ? "page" : undefined} onClick={page.onOpen}>{page.icon} {page.name}</button>
          ))}
          <button type="button" aria-expanded={menu?.key === "backup"} onClick={(event) => toggleMenu("backup", event.currentTarget)}><BackupIcon /> Backup and import</button>
        </nav>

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
      </aside>
      {menu && !props.collapsed && <SideMenu anchor={menu.anchor} label="Actions" onClose={closeMenu}>{menuItems(menu.key)}</SideMenu>}
      {deleting && deleteQuestion(deleting)}
    </ResizablePane>
  );
}
