"use client";
// 浮层（界面设计第 9 节）：背后的画面暗下来并轻微模糊（4px）；Esc 关闭；同一时间最多一层浮层
import * as Dialog from "@radix-ui/react-dialog";
import clsx from "clsx";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";

export function Drawer({ open, onClose, title, children, footer, width = 420, modal = false }:
  { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number; modal?: boolean }) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()} modal={modal}>
      <Dialog.Portal>
        {modal && <Dialog.Overlay className="fixed inset-0 z-40 bg-[rgba(var(--scrim-rgb),0.55)] backdrop-blur-[6px] fade-in" />}
        <Dialog.Content
          onInteractOutside={(e) => !modal && e.preventDefault()}
          onOpenAutoFocus={(e) => !modal && e.preventDefault()}
          onCloseAutoFocus={(e) => !modal && e.preventDefault()}
          className="fixed bottom-4 right-4 top-4 z-50 flex flex-col overflow-hidden rounded-[22px] border border-[var(--glass-line)] bg-[var(--glass-solid)] outline-none"
          style={{ width, animation: "drawerin 240ms var(--ease) both", boxShadow: "0 24px 60px var(--shadow)" }}
        >
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <Dialog.Title className="text-[17px] font-semibold text-t1">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <button aria-label="关闭" className="inline-flex h-9 w-9 items-center justify-center rounded-[11px] border border-[var(--field-line)] bg-chip text-t2 transition-colors hover:text-t1"><X size={16} strokeWidth={1.6} /></button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{typeof title === "string" ? title : "详情"}</Dialog.Description>
          <div className="flex-1 overflow-y-auto px-6 py-6">{children}</div>
          {footer && <div className="flex flex-wrap gap-3 border-t border-line px-6 py-4">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
      <style>{`@keyframes drawerin { from { transform: translateX(24px); opacity: 0 } to { transform: none; opacity: 1 } }`}</style>
    </Dialog.Root>
  );
}

export function Modal({ open, onClose, title, children, width = 420, footer }:
  { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: number; footer?: ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        {/* 居中用外层 grid，不用 translate（浮现动画会覆盖 transform） */}
        <Dialog.Overlay className="fixed inset-0 z-50 grid place-items-center bg-[rgba(var(--scrim-rgb),0.6)] backdrop-blur-[6px] fade-in">
        <Dialog.Content
          className="max-h-[88vh] overflow-y-auto rounded-[24px] border border-[var(--glass-line)] bg-[var(--glass-solid)] outline-none rise"
          style={{ width, boxShadow: "0 30px 80px var(--shadow)" }}
        >
          <div className="flex items-center justify-between px-7 pt-6">
            <Dialog.Title className="text-xl font-semibold text-t1">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <button aria-label="关闭" className="inline-flex h-9 w-9 items-center justify-center rounded-[11px] border border-[var(--field-line)] bg-chip text-t2 transition-colors hover:text-t1"><X size={16} strokeWidth={1.6} /></button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{typeof title === "string" ? title : "对话框"}</Dialog.Description>
          <div className="px-7 pb-6 pt-4">{children}</div>
          {footer && <div className="flex justify-end gap-3 border-t border-line px-7 py-4">{footer}</div>}
        </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** 确认窗（锁定角色、删除等）：一句话说明后果；危险操作的按钮用 ember 描边 */
export function ConfirmDialog({ open, onClose, title, message, confirmText, danger, onConfirm, busy }:
  { open: boolean; onClose: () => void; title: string; message: ReactNode; confirmText: string; danger?: boolean; onConfirm: () => void; busy?: boolean }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>再想想</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} busy={busy}>{confirmText}</Button>
        </>
      }
    >
      <p className={clsx("text-base leading-[1.8] text-t2")}>{message}</p>
    </Modal>
  );
}
