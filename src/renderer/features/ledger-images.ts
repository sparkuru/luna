import { useEffect, useState, useRef } from "react";
import type { Transaction } from "../../shared/domain";
import { scopedRead, useApp } from "../data/local";
type ImageViewerState = {
  transactionId: string;
  attachmentId: string;
  title: string;
  returnFocus: string;
  attachments: readonly NonNullable<Transaction["attachments"]>[number][];
  index: number;
  metadata: NonNullable<Transaction["attachments"]>[number];
  url?: string;
  loading: boolean;
  error?: string;
};

export function useLedgerImages() {
  const app = useApp();
  const [imageViewer, setImageViewer] = useState<ImageViewerState | null>(null);
  const imageRequest = useRef(0);
  const imageUrl = useRef<string | null>(null);
  const revokeImageUrl = () => {
    if (imageUrl.current !== null) URL.revokeObjectURL(imageUrl.current);
    imageUrl.current = null;
  };
  useEffect(
    () => () => {
      imageRequest.current += 1;
      revokeImageUrl();
    },
    [],
  );
  function closeImageViewer() {
    const returnFocus = imageViewer?.returnFocus;
    imageRequest.current += 1;
    revokeImageUrl();
    setImageViewer(null);
    if (returnFocus !== undefined)
      queueMicrotask(() => document.getElementById(returnFocus)?.focus());
  }
  async function openImageViewer(
    transactionId: string,
    title: string,
    attachments: readonly NonNullable<Transaction["attachments"]>[number][],
    index: number,
    returnFocus: string,
  ) {
    const metadata = attachments[index];
    if (metadata === undefined) return;
    const request = ++imageRequest.current;
    revokeImageUrl();
    setImageViewer({
      transactionId,
      attachmentId: metadata.id,
      title,
      returnFocus,
      attachments,
      index,
      metadata,
      loading: true,
    });
    try {
      const result = await scopedRead(app.scope, () =>
        window.lunaLedger.readTransactionImage(transactionId, metadata.id),
      );
      if (request !== imageRequest.current) {
        result.bytes.fill(0);
        return;
      }
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(result.bytes)], { type: result.mime }),
      );
      result.bytes.fill(0);
      imageUrl.current = url;
      setImageViewer((current) =>
        current === null || request !== imageRequest.current
          ? current
          : { ...current, url, loading: false },
      );
    } catch (cause) {
      if (request === imageRequest.current)
        setImageViewer((current) =>
          current === null
            ? current
            : { ...current, loading: false, error: app.errorMessage(cause) },
        );
    }
  }
  return { imageViewer, openImageViewer, closeImageViewer };
}
