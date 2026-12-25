import { useState } from "react";
import type { Dispatch, DragEvent, SetStateAction } from "react";
import { dropDashboard, isDescendant, moveDashboard, moveFolderInto } from "../dashboard";
import type { Dashboard, Folder } from "../types";

interface SidebarDragOptions {
  folders: Folder[];
  dashboards: Dashboard[];
  setFolders: Dispatch<SetStateAction<Folder[]>>;
  setDashboards: Dispatch<SetStateAction<Dashboard[]>>;
  setCollapsedFolderIds: Dispatch<SetStateAction<string[]>>;
}

/** Drag-and-drop ordering and nesting of folders and dashboards in the sidebar. */
export function useSidebarDrag({
  folders, dashboards, setFolders, setDashboards, setCollapsedFolderIds,
}: SidebarDragOptions) {
  const [draggedFolderId, setDraggedFolderId] = useState("");
  const [draggedDashboardId, setDraggedDashboardId] = useState("");
  const [folderDropId, setFolderDropId] = useState("");
  const [dropInside, setDropInside] = useState(false);
  const [dashboardDropId, setDashboardDropId] = useState("");
  const [rootDrop, setRootDrop] = useState(false);

  function clearSidebarDrag() {
    setDraggedFolderId("");
    setDraggedDashboardId("");
    setFolderDropId("");
    setDashboardDropId("");
    setDropInside(false);
    setRootDrop(false);
  }

  function rootIds() {
    return [...folders.filter((folder) => folder.parentId === "").map((folder) => folder.id),
      ...dashboards.filter((dashboard) => dashboard.folderId === "").map((dashboard) => dashboard.id)]
      .sort((a, b) => {
        const orderOf = (id: string) =>
          folders.find((folder) => folder.id === id)?.order ?? dashboards.find((dashboard) => dashboard.id === id)?.order ?? 0;
        return orderOf(a) - orderOf(b);
      });
  }

  function applyRootOrder(ids: string[]) {
    const rank = new Map(ids.map((id, index) => [id, index + 1]));
    setFolders((prev) => prev.map((folder) =>
      folder.parentId === "" && rank.has(folder.id)
        ? { ...folder, order: rank.get(folder.id)! }
        : folder));
    setDashboards((prev) => prev.map((dashboard) =>
      dashboard.folderId === "" && rank.has(dashboard.id)
        ? { ...dashboard, order: rank.get(dashboard.id)! }
        : dashboard));
  }

  function reorderRoot(dragId: string, targetId: string, after = false) {
    const ids = rootIds();
    if (!ids.includes(targetId) || dragId === targetId) return;
    const next = ids.filter((id) => id !== dragId);
    next.splice(next.indexOf(targetId) + (after ? 1 : 0), 0, dragId);
    applyRootOrder(next);
    setFolders((prev) => prev.map((folder) => folder.id === dragId && folder.parentId !== "" ? { ...folder, parentId: "" } : folder));
    setDashboards((prev) => prev.map((dashboard) => dashboard.id === dragId && dashboard.folderId !== "" ? { ...dashboard, folderId: "" } : dashboard));
  }

  function folderDragStart(event: DragEvent<HTMLElement>, id: string) {
    setDraggedFolderId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", `folder:${id}`);
  }

  function folderDragOver(event: DragEvent<HTMLElement>, id: string) {
    if ((!draggedFolderId && !draggedDashboardId) ||
        (draggedFolderId === id) ||
        (draggedFolderId && isDescendant(folders, id, draggedFolderId))) return;
    event.preventDefault();
    event.stopPropagation();
    const head = event.currentTarget.querySelector(".folder-head") ?? event.currentTarget;
    const rect = head.getBoundingClientRect();
    setDropInside(event.clientY > rect.top + rect.height * 0.45);
    setFolderDropId(id);
    setDashboardDropId("");
    setRootDrop(false);
  }

  function folderDrop(event: DragEvent<HTMLElement>, id: string) {
    event.preventDefault();
    event.stopPropagation();
    const source = draggedFolderId || draggedDashboardId;
    if (source && source !== id) {
      if (dropInside) {
        if (draggedFolderId) {
          setFolders((prev) => moveFolderInto(prev, draggedFolderId, id));
          setCollapsedFolderIds((prev) => prev.filter((folderId) => folderId !== id));
        } else {
          setDashboards((prev) => moveDashboard(prev, draggedDashboardId, { folderId: id }));
        }
      } else {
        reorderRoot(source, id);
      }
    }
    clearSidebarDrag();
  }

  function dashboardDragStart(event: DragEvent<HTMLElement>, id: string) {
    setDraggedDashboardId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", `dashboard:${id}`);
  }

  function dashboardDragOver(event: DragEvent<HTMLElement>, id: string) {
    const source = draggedDashboardId || draggedFolderId;
    if (!source || source === id) return;
    // A folder has no place among the dashboards of a folder; the folder around them takes it.
    if (draggedFolderId && dashboards.find((item) => item.id === id)?.folderId) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setDropInside(event.clientY > rect.top + rect.height / 2);
    setDashboardDropId(id);
    setFolderDropId("");
    setRootDrop(false);
  }

  function dashboardDrop(event: DragEvent<HTMLElement>, id: string) {
    const folderId = dashboards.find((item) => item.id === id)?.folderId ?? "";
    if (draggedFolderId && folderId) return;
    event.preventDefault();
    event.stopPropagation();
    const source = draggedDashboardId || draggedFolderId;
    if (source && source !== id) {
      if (folderId) setDashboards((prev) => dropDashboard(prev, source, id, dropInside));
      else reorderRoot(source, id, dropInside);
    }
    clearSidebarDrag();
  }

  function rootDragOver(event: DragEvent<HTMLElement>) {
    if (!draggedDashboardId && !draggedFolderId) return;
    event.preventDefault();
    setRootDrop(true);
    setFolderDropId("");
    setDashboardDropId("");
  }

  function dropOnRoot(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const source = draggedDashboardId || draggedFolderId;
    if (source) {
      setFolders((prev) => prev.map((folder) => folder.id === source ? { ...folder, parentId: "" } : folder));
      setDashboards((prev) => prev.map((dashboard) => dashboard.id === source ? { ...dashboard, folderId: "" } : dashboard));
      applyRootOrder([...rootIds().filter((id) => id !== source), source]);
    }
    clearSidebarDrag();
  }

  return {
    draggedFolderId, draggedDashboardId, folderDropId, dashboardDropId, rootDrop, dropInside,
    folderDragStart, folderDragOver, folderDrop,
    dashboardDragStart, dashboardDragOver, dashboardDrop, rootDragOver, dropOnRoot, clearSidebarDrag,
  };
}
