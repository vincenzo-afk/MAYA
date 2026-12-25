import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useRef, type ReactNode } from "react";

/** Every overlay uses this: focus moves in, stays in, and returns to where it was. Escape closes the top one. */
export function MayaDialog({ title, hideTitle = false, closeLabel, onClose, className = "maya-modal", backdropClassName = "", dismissOutside = true, children }: {
  title: string;
  hideTitle?: boolean;
  closeLabel: string;
  onClose: () => void;
  className?: string;
  backdropClassName?: string;
  dismissOutside?: boolean;
  children: ReactNode;
}) {
  // These dialogs have no Radix trigger, so remember which control opened them.
  const opener = useRef(document.activeElement as HTMLElement | null);
  return <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className={`maya-modal-backdrop ${backdropClassName}`}>
        <Dialog.Content className={className} aria-describedby={undefined} onCloseAutoFocus={(event) => { event.preventDefault(); if (opener.current?.isConnected) opener.current.focus(); }} onInteractOutside={(event) => { if (!dismissOutside || (event.target as Element | null)?.closest?.("[data-sonner-toaster]")) event.preventDefault(); }}>
          <Dialog.Close className="maya-close" aria-label={closeLabel}><X size={18}/></Dialog.Close>
          <Dialog.Title className={hideTitle ? "sr-only" : undefined}>{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Portal>
  </Dialog.Root>;
}
