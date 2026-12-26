import { useState } from "react";
import { ChevronDownIcon, ExportIcon, ImageDownIcon } from "./icons";
import SideMenu from "./SideMenu";

/** Saves the dashboard as a file. */
export default function ExportMenu({ scope, disabled, exporting, onExport }: {
  /** What ends up in the file, in words. */
  scope: string;
  disabled: boolean;
  exporting: boolean;
  onExport: (format: "png" | "pdf") => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  function choose(format: "png" | "pdf") {
    setAnchor(null);
    onExport(format);
  }

  return (
    <>
      <button
        type="button"
        className="btn subtle menu-button"
        disabled={disabled || exporting}
        aria-expanded={!!anchor}
        title={`Export ${scope} as an image or a PDF`}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
      >
        <span>{exporting ? "Exporting…" : "Export"}</span>
        <ChevronDownIcon />
      </button>
      {anchor && (
        <SideMenu anchor={anchor} label="Export" onClose={() => setAnchor(null)}>
          <button type="button" onClick={() => choose("png")}><ImageDownIcon /> PNG image</button>
          <button type="button" onClick={() => choose("pdf")}><ExportIcon /> PDF document</button>
        </SideMenu>
      )}
    </>
  );
}
