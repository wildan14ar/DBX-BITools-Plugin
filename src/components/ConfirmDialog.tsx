import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { TrashIcon } from "./icons";

/** Asks before something is deleted, in the middle of the window. */
export default function ConfirmDialog({ title, children, onCancel, onConfirm }: {
  title: string;
  children: ReactNode;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement | null>(null);

  // A modal dialog keeps the focus inside and closes with Escape by itself.
  useEffect(() => { dialog.current?.showModal(); }, []);

  return createPortal(
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-text"
      onClose={onCancel}
      onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}
    >
      <div className="confirm-body">
        <span className="confirm-icon"><TrashIcon /></span>
        <div>
          <h2 id="confirm-title">{title}</h2>
          <p id="confirm-text">{children}</p>
        </div>
      </div>
      <div className="confirm-actions">
        <button type="button" className="btn subtle" autoFocus onClick={onCancel}>Cancel</button>
        <button type="button" className="btn side-delete" onClick={onConfirm}>Delete</button>
      </div>
    </dialog>,
    document.body,
  );
}
