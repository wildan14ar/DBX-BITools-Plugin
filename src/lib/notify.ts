import { toast } from "sonner";

const NOTICE_ID = "bitools-notice";

/** The text of anything thrown. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The one way BITools tells people something. A new message replaces the last
 * one; pass an id of its own for a message that must stay beside the others.
 */
export const notify = {
  info: (text: string, id = NOTICE_ID) => { toast(text, { id }); },
  success: (text: string, id = NOTICE_ID) => { toast.success(text, { id }); },
  error: (text: string, id = NOTICE_ID) => { toast.error(text, { id }); },
};
