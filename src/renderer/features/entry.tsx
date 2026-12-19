import { useEffect, useRef, useState } from "react";
import { Calculator, ChevronDown, ImagePlus, Search, X } from "lucide-react";
import type { Transaction, TransactionType } from "../../shared/domain";
import { formatMinorUnits, isLocalDate } from "../../shared/domain";
import {
  AmountExpressionError,
  evaluateAmountExpression,
} from "../../shared/amount-expression";
import {
  MAX_SOURCE_IMAGE_BYTES,
  validateNormalizedImage,
  validateSourceImage,
  type AttachmentMetadata,
  type AttachmentRef,
} from "../../shared/attachment-contract";
import { useApp, useLocalWrite, errorCode } from "../data/local";
import {
  ActionIcon,
  Button,
  FileButton,
  Input,
  Modal,
  NativeSelect,
  Paper,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { useEntryDraft } from "./entry-draft";
import styles from "./entry.module.css";
import { TransactionDate } from "./transaction-date";
import { Field } from "../components/form";
import {
  closeAndroidSelectedImages,
  isAndroidImageInputAvailable,
  isAndroidImagePickerCancelled,
  pickAndroidImages,
  readAndroidSelectedImage,
} from "../../web/android-image-input";
import { secureRandomId } from "../../shared/secure-random";
import { getClientSurface } from "../client-surface";

export interface Entry {
  type: "income" | "expense";
  transaction?: Transaction;
  returnFocus: string;
}

interface EntryAttachment {
  ref: AttachmentRef;
  metadata: AttachmentMetadata;
  previewUrl?: string;
}

function calculatorTokenForKey(key: string): string | null {
  if (/^\d$/.test(key) || key === ".") return key;
  if (["+", "-", "×", "÷"].includes(key)) return key;
  if (key === "*" || key.toLowerCase() === "x") return "×";
  if (key === "/") return "÷";
  if (key.toLowerCase() === "c") return "clear";
  if (key === "Backspace") return "backspace";
  if (key === "=" || key === "Enter") return "=";
  return null;
}

async function normalizeImageFile(file: File): Promise<{
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png";
  width: number;
  height: number;
}> {
  if (file.size === 0 || file.size > MAX_SOURCE_IMAGE_BYTES)
    throw new Error("LUNA_ERROR:attachment-source-too-large");
  const sourceBytes = new Uint8Array(await file.arrayBuffer());
  try {
    return await normalizeImageBytes(sourceBytes, file.type);
  } finally {
    sourceBytes.fill(0);
  }
}

async function normalizeImageBytes(
  sourceBytes: Uint8Array,
  declaredMime: string,
): Promise<{
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png";
  width: number;
  height: number;
}> {
  const source = validateSourceImage(sourceBytes, declaredMime);
  let drawable: ImageBitmap | HTMLImageElement | undefined;
  let objectUrl: string | undefined;
  const sourceCopy = new Uint8Array(sourceBytes.byteLength);
  sourceCopy.set(sourceBytes);
  const sourceBlob = new Blob([sourceCopy.buffer], { type: declaredMime });
  sourceCopy.fill(0);
  try {
    if (typeof createImageBitmap === "function") {
      drawable = await createImageBitmap(sourceBlob, {
        imageOrientation: "from-image",
      });
    } else {
      const url = URL.createObjectURL(sourceBlob);
      objectUrl = url;
      const image = new Image();
      drawable = await new Promise<HTMLImageElement>((resolve, reject) => {
        image.onload = () => resolve(image);
        image.onerror = () =>
          reject(new Error("LUNA_ERROR:attachment-invalid-source"));
        image.src = url;
      });
    }
    const decodedWidth =
      "naturalWidth" in drawable ? drawable.naturalWidth : drawable.width;
    const decodedHeight =
      "naturalHeight" in drawable ? drawable.naturalHeight : drawable.height;
    if (
      !Number.isSafeInteger(decodedWidth) ||
      !Number.isSafeInteger(decodedHeight) ||
      decodedWidth < 1 ||
      decodedHeight < 1
    )
      throw new Error("LUNA_ERROR:attachment-invalid-source");
    const scale = Math.min(1, 2048 / decodedWidth, 2048 / decodedHeight);
    const width = Math.max(1, Math.round(decodedWidth * scale));
    const height = Math.max(1, Math.round(decodedHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (context === null)
      throw new Error("LUNA_ERROR:attachment-crypto-unavailable");
    if (drawable === undefined)
      throw new Error("LUNA_ERROR:attachment-invalid-source");
    if (!source.hasAlpha) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(drawable, 0, 0, width, height);
    const mime = source.hasAlpha ? "image/png" : "image/jpeg";
    const normalizedBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (value) =>
          value === null
            ? reject(new Error("LUNA_ERROR:attachment-invalid-source"))
            : resolve(value),
        mime,
        0.9,
      );
    });
    const bytes = new Uint8Array(await normalizedBlob.arrayBuffer());
    validateNormalizedImage(bytes, mime, width, height);
    return { bytes, mime, width, height };
  } finally {
    if (objectUrl !== undefined) URL.revokeObjectURL(objectUrl);
    if (
      drawable !== undefined &&
      "close" in drawable &&
      typeof drawable.close === "function"
    )
      drawable.close();
  }
}

export function TransactionDialog({
  entry,
  open,
  close,
  saved,
}: {
  entry: Entry;
  open: boolean;
  close(): void;
  saved(): void;
}) {
  const app = useApp();
  const { message: m, snapshot } = app;
  const workspace = snapshot.workspace!;
  const isWebSurface = getClientSurface() === "web";
  const isMobileSurface = getClientSurface() === "mobile";
  const original = entry.transaction;
  const zh = app.locale === "zh-CN";
  const activeAccounts = snapshot.finance?.accounts.filter(account => !account.archived && account.currency === workspace.currency) ?? [];
  const source = original?.financeHeadId
    ? snapshot.finance?.entries.find(item => item.id === original.id && item.headId === original.financeHeadId)
    : undefined;
  const initialAccount = useRef(source?.movements[0]?.accountId ?? "");
  const [accountId, setAccountId] = useState(initialAccount.current);
  const {
    draft,
    patchDraft,
    fieldsDirty,
    expression,
    calculationDisplay,
    change,
    changeAmount,
    pressCalculator: pressKey,
    error,
    errorField,
    setError,
  } = useEntryDraft(entry);
  const resetFile = useRef<() => void>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryVisited, setCategoryVisited] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");
  const [calculatorOpen, setCalculatorOpen] = useState(!isWebSurface);
  const [advancedOpen, setAdvancedOpen] = useState(Boolean(original));
  const [imageBusy, setImageBusy] = useState(false);
  const [attachments, setAttachments] = useState<EntryAttachment[]>(() =>
    (original?.attachments ?? []).map((metadata) => ({
      ref: { attachmentId: metadata.id },
      metadata,
    })),
  );
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  const objectUrls = useRef(new Set<string>());
  const draftSessionId = useRef(secureRandomId("entry"));
  const mutation = useLocalWrite();
  const [splitting, setSplitting] = useState(draft.splits.length > 0);
  const [activeSplit, setActiveSplit] = useState(0);
  const currentSplit = splitting ? draft.splits[activeSplit] : undefined;
  const parsedSplits = draft.splits.map(({ category, amount, expression }) => {
    try {
      const amountMinor = evaluateAmountExpression(expression ?? amount, workspace.precision);
      return { category, amountMinor: BigInt(amountMinor) > 0n ? amountMinor : "0" };
    } catch {
      return { category, amountMinor: "0" };
    }
  });
  const splitTotal = parsedSplits.reduce((sum, row) => sum + BigInt(row.amountMinor), 0n);
  function updateSplits(rows: typeof draft.splits, focus?: number) {
    setError("");
    if (rows.length === 1) {
      const [remaining] = rows;
      patchDraft({ splits: [], category: remaining!.category });
      changeAmount(remaining!.expression ?? remaining!.amount);
      setSplitting(false);
    } else {
      patchDraft({ splits: rows });
    }
    if (focus !== undefined) setActiveSplit(focus);
    if (focus !== undefined) requestAnimationFrame(() =>
      document.getElementById(rows.length > 1 ? `split-category-${focus}` : "choose-category")?.focus(),
    );
  }
  function addSplit() {
    const rows = draft.splits.length ? draft.splits : [{ category: draft.category, amount: expression }];
    updateSplits([...rows, { category: "", amount: "" }], splitting ? rows.length : 0);
  }
  function selectMode(split: boolean) {
    if (split === splitting) return;
    setError("");
    setSplitting(split);
    if (split && !draft.splits.length) addSplit();
  }
  function editSplit(index: number, patch: Partial<typeof draft.splits[number]>) {
    updateSplits(draft.splits.map((row, i) => i === index ? { ...row, ...patch } : row));
  }
  function pressCalculator(token: string) {
    pressKey(token, currentSplit && {
      expression: currentSplit.expression ?? currentSplit.amount,
      write: (value, display) => editSplit(activeSplit, display === undefined
        ? { expression: value, display: undefined }
        : { amount: value, expression: undefined, display }),
    });
  }
  const initialAttachmentKey = (original?.attachments ?? [])
    .map((item) => item.id)
    .join("|");
  const attachmentKey = attachments.map((item) => item.metadata.id).join("|");
  const modeChanged = splitting !== ((original?.splits.length ?? 0) > 1);
  const dirty = fieldsDirty || modeChanged || accountId !== initialAccount.current ||
    attachmentKey !== initialAttachmentKey;
  useEffect(() => {
    app.setDirty("entry", dirty);
    return () => app.setDirty("entry", false);
  }, [dirty]);
  useEffect(() => {
    return () => {
      for (const url of objectUrls.current) URL.revokeObjectURL(url);
      for (const item of attachmentsRef.current) {
        if (item.ref.draftToken !== undefined)
          void window.lunaLedger
            .discardDraftImage(item.ref.draftToken)
            .catch(() => undefined);
      }
    };
  }, []);
  const busyRef = useRef(false);
  const handleCalculatorKeyDown = (
    event: React.KeyboardEvent<HTMLFormElement>,
  ) => {
    if (
      (!isMobileSurface && !calculatorOpen) ||
      event.nativeEvent.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    const target = event.target;
    if (!(target instanceof Element) || target.id === "calculator-target") return;
    const isAmountField = target.id === "transaction-amount" || target.id.startsWith("split-amount-");
    const isCalculatorControl = target.closest(".calculator") !== null;
    if (!isAmountField && !isCalculatorControl) return;
    const token = calculatorTokenForKey(event.key);
    if (token === null) return;
    if (event.key === "Enter" && target.closest(".calculator-grid button") !== null)
      return;

    event.preventDefault();
    pressCalculator(token);
  };
  const calculatorDisplayExpression = (currentSplit?.expression ?? currentSplit?.amount ?? expression)
    .replaceAll("*", "×")
    .replaceAll("/", "÷");
  const calculatorDisplayValue =
    (splitting ? currentSplit?.display : calculationDisplay) || calculatorDisplayExpression || "\u00a0";
  const calculatorTarget = splitting && (
    <NativeSelect
      id="calculator-target"
      classNames={{ input: styles.choice! }}
      aria-label={zh ? "计算器当前分项" : "Calculator target"}
      value={String(activeSplit)}
      onChange={event => setActiveSplit(Number(event.currentTarget.value))}
      data={draft.splits.map((row, i) => ({
        value: String(i),
        label: [zh ? `分项 ${i + 1}` : `Split ${i + 1}`,
          snapshot.categories?.find(item => item.id === row.category)?.name,
        ].filter(Boolean).join(" · "),
      }))}
    />
  );
  const keypad = useRef<HTMLDivElement>(null);
  const calculatorControls = () => (
    <div ref={keypad} className={`calculator-grid ${styles.keys}`}>
      {[
        "7",
        "8",
        "9",
        "+",
        "4",
        "5",
        "6",
        "-",
        "1",
        "2",
        "3",
        "×",
        ".",
        "0",
        "clear",
        "÷",
        "=",
        "backspace",
      ].map((token) => (
        <Button
          key={token}
          type="button"
          variant={
            token === "="
              ? "filled"
              : ["+", "-", "×", "÷"].includes(token)
                ? "light"
                : "default"
          }
          px={0}
          h={token === "=" ? 52 : 48}
          className={token === "=" ? styles.equals! : ""}
          aria-label={
            token === "="
              ? m("calculatorEquals")
              : token === "clear"
                ? m("calculatorClear")
                : token === "backspace"
                  ? m("calculatorBackspace")
                  : token
          }
          onClick={() => pressCalculator(token)}
        >
          {token === "backspace"
            ? "⌫"
            : token === "clear"
              ? "C"
              : token === "="
                ? "="
                : token}
        </Button>
      ))}
    </div>
  );
  const previousLayer = useRef<"category" | "entry" | null>(null);
  useEffect(() => {
    const previous = previousLayer.current;
    previousLayer.current = !open ? null : categoryOpen ? "category" : "entry";
    if (!open && previous) {
      (
        document.getElementById(entry.returnFocus) ??
        document.getElementById("record-expense")
      )?.focus();
    } else if (open && !categoryOpen && previous === "category") {
      document
        .getElementById("choose-category")
        ?.focus({ preventScroll: true });
    }
  }, [open, categoryOpen, entry.returnFocus]);
  const requestClose = () => {
    if (!mutation.isPending && !imageBusy) close();
  };
  useEffect(() => {
    if (!open) {
      setCategoryVisited(false);
      return;
    }
    const back = (event: Event) => {
      if (event.defaultPrevented) return;
      if (event.type === "luna:navigate-back") event.preventDefault();
      if (categoryOpen) setCategoryOpen(false);
      else requestClose();
    };
    window.addEventListener("luna:back", back);
    window.addEventListener("luna:navigate-back", back, true);
    return () => {
      window.removeEventListener("luna:back", back);
      window.removeEventListener("luna:navigate-back", back, true);
    };
  }, [open, categoryOpen, close, mutation.isPending, imageBusy]);
  const categoriesForType = (type: TransactionType) => [
    ...(snapshot.categories ?? [])
      .filter(
        (category) =>
          category.type === type &&
          category.deletedAt === null &&
          (category.enabled || category.id === draft.category),
      )
      .sort(
        (left, right) =>
          left.position - right.position || left.id.localeCompare(right.id),
      ),
  ];
  const categories = categoriesForType(draft.type);
  const selectedCategory = (snapshot.categories ?? []).find(
    (category) => category.id === draft.category,
  );
  const categoryDisplay = selectedCategory?.name ?? "";
  const enabledCategories = categories.filter((category) => category.enabled);
  const quickCategories = enabledCategories.slice(0, 5);
  if (
    selectedCategory?.enabled &&
    !quickCategories.some((category) => category.id === selectedCategory.id)
  ) {
    quickCategories.splice(4, 1, selectedCategory);
  }
  const changeType = (type: TransactionType) => {
    if (type === draft.type) return;
    if (draft.splits.length) {
      if ((draft.category || draft.splits.some(row => row.category)) && !window.confirm(m("changeTypeCategoryConfirm"))) return;
      patchDraft({ type, category: "", splits: draft.splits.map(row => ({ ...row, category: "" })) });
      return;
    }
    const currentCategory = draft.category.trim();
    const compatible =
      currentCategory === "" ||
      categoriesForType(type).some(
        (category) => category.id === currentCategory,
      );
    if (!compatible) {
      if (!window.confirm(m("changeTypeCategoryConfirm"))) return;
      patchDraft({ type, category: "" });
      return;
    }
    change("type", type);
  };
  async function addImages(files: File[] | null) {
    const android = isAndroidImageInputAvailable();
    if (!android && (files === null || files.length === 0)) return;
    setImageBusy(true);
    setError("");
    const staged: EntryAttachment[] = [];
    let nativeImages: Awaited<ReturnType<typeof pickAndroidImages>> = [];
    try {
      if (android) nativeImages = await pickAndroidImages();
      const count = android ? nativeImages.length : (files?.length ?? 0);
      if (count === 0) return;
      if (attachments.length + count > 9) {
        setError(m("imageLimit"));
        return;
      }
      const stage = async (
        normalized: Awaited<ReturnType<typeof normalizeImageBytes>>,
      ) => {
        try {
          const result = await window.lunaLedger.stageTransactionImage(
            draftSessionId.current,
            normalized.bytes,
            normalized.mime,
            normalized.width,
            normalized.height,
          );
          const previewBytes = new Uint8Array(normalized.bytes.byteLength);
          previewBytes.set(normalized.bytes);
          const previewUrl = URL.createObjectURL(
            new Blob([previewBytes], { type: normalized.mime }),
          );
          objectUrls.current.add(previewUrl);
          staged.push({
            ref: { draftToken: result.draftToken },
            metadata: result.metadata,
            previewUrl,
          });
        } finally {
          normalized.bytes.fill(0);
        }
      };
      if (android) {
        for (const image of nativeImages) {
          const sourceBytes = await readAndroidSelectedImage(image);
          try {
            await stage(await normalizeImageBytes(sourceBytes, image.mime));
          } finally {
            sourceBytes.fill(0);
          }
        }
      } else {
        for (const file of Array.from(files ?? []))
          await stage(await normalizeImageFile(file));
      }
      setAttachments((current) => [...current, ...staged]);
    } catch (cause) {
      for (const item of staged) {
        if (item.previewUrl !== undefined) {
          URL.revokeObjectURL(item.previewUrl);
          objectUrls.current.delete(item.previewUrl);
        }
        if (item.ref.draftToken !== undefined)
          void window.lunaLedger
            .discardDraftImage(item.ref.draftToken)
            .catch(() => undefined);
      }
      if (!isAndroidImagePickerCancelled(cause))
        setError(app.errorMessage(cause));
    } finally {
      if (android) await closeAndroidSelectedImages(nativeImages);
      setImageBusy(false);
    }
  }
  function removeImage(item: EntryAttachment) {
    if (item.previewUrl !== undefined) {
      URL.revokeObjectURL(item.previewUrl);
      objectUrls.current.delete(item.previewUrl);
    }
    if (item.ref.draftToken !== undefined)
      void window.lunaLedger
        .discardDraftImage(item.ref.draftToken)
        .catch(() => undefined);
    setAttachments((current) =>
      current.filter((candidate) => candidate !== item),
    );
  }
  async function save() {
    if (busyRef.current || imageBusy) return;
    busyRef.current = true;
    setError("");
    try {
      if (splitting) {
        const invalid = parsedSplits.findIndex(row => !row.category || row.amountMinor === "0");
        if (invalid >= 0) {
          setError(m("splitInvalid"));
          const field = !parsedSplits[invalid]?.category ? "category" : "amount";
          document.getElementById(`split-${field}-${invalid}`)?.focus();
          return;
        }
      }
      const amountMinor = splitting
        ? splitTotal.toString()
        : evaluateAmountExpression(expression, workspace.precision);
      if (BigInt(amountMinor) <= 0n) throw new Error("LUNA_ERROR:invalid-amount");
      if (!splitting && !draft.category.trim())
        throw new Error("LUNA_ERROR:invalid-category");
      if (!isLocalDate(draft.date)) throw new Error("LUNA_ERROR:invalid-date");
      const value = {
        type: draft.type,
        amountMinor,
        date: draft.date,
        splits: splitting ? parsedSplits : [{ category: draft.category.trim(), amountMinor }],
        merchant: draft.merchant,
        paymentMethod: draft.payment,
        notes: draft.notes,
        // An explicit empty list means “remove all images” on update; omitting
        // the field intentionally preserves existing attachments at the host.
        attachments: attachments.map((item) => item.ref),
      };
      const account = activeAccounts.find(item => item.id === accountId);
      if ((original?.financeHeadId && (!source || source.movements.length !== 1 || !account)) ||
          (accountId && (!account || attachments.length || (original && !original.financeHeadId)))) {
        setError(zh ? "账户或记录已变更，请重新打开。" : "Account or record changed. Reopen the entry.");
        return;
      }
      if (account && draft.date < account.openingDate) {
        setError(zh ? `日期不得早于账户期初 ${account.openingDate}` : `Choose a date on or after ${account.openingDate}.`, "date");
        document.getElementById("transaction-date")?.focus();
        return;
      }
      const signed = (minor: string) => draft.type === "expense" ? "-" + minor : minor;
      const refreshed = await mutation.mutateAsync({
        write: () => account
          ? window.lunaLedger.saveFinance({
              kind: "post",
              ...(source ? { id: source.id, headId: source.headId } : {}),
              date: value.date, notes: value.notes, merchant: value.merchant, paymentMethod: value.paymentMethod,
              movements: [{ accountId, amountMinor: signed(amountMinor) }],
              splits: value.splits.map(row => ({ ...row, amountMinor: signed(row.amountMinor) })),
            })
          : original
            ? window.lunaLedger.updateTransaction(
                original.id,
                value,
                original.revision,
              )
            : window.lunaLedger.createTransaction(value),
        saved: () => {
          app.setDirty("entry", false);
          saved();
        },
      });
      if (refreshed)
        app.announce(m(original ? "transactionUpdated" : "transactionSaved"));
    } catch (cause) {
      const code = errorCode(cause);
      const field =
        cause instanceof AmountExpressionError || code === "invalid-amount"
          ? "amount"
          : code === "invalid-category"
            ? "category"
            : code === "invalid-date"
              ? "date"
              : null;
      setError(
        cause instanceof AmountExpressionError
          ? m("amountExpressionInvalid")
          : app.errorMessage(cause),
        field,
      );
      document
        .getElementById(
          field === "category"
            ? splitting ? "split-category-0" : "choose-category"
            : field
              ? `transaction-${field}`
              : "transaction-alert",
        )
        ?.focus();
    } finally {
      busyRef.current = false;
    }
  }
  const attachmentPicker = (
    <div className="attachment-picker">
      <div className="attachment-picker-card">
        <span className="attachment-picker-icon" aria-hidden="true">
          <ImagePlus size={20} />
        </span>
        <div className="attachment-picker-copy">
          <strong>{m("addImage")}</strong>
          <p className="helper">{m("imageHelp")}</p>
        </div>
        {isAndroidImageInputAvailable() ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => void addImages(null)}
            disabled={imageBusy || mutation.isPending}
          >
            {m("chooseImages")}
          </Button>
        ) : (
          <FileButton
            multiple
            name="images"
            inputProps={{ id: "transaction-images" }}
            resetRef={resetFile}
            accept="image/jpeg,image/png,image/webp"
            disabled={imageBusy || mutation.isPending}
            onChange={(files) => {
              void addImages(files);
              resetFile.current?.();
            }}
          >
            {(props) => (
              <Button {...props} variant="light">
                {m("chooseImages")}
              </Button>
            )}
          </FileButton>
        )}
      </div>
      {(imageBusy || attachments.length > 0) && (
        <div
          className="attachment-picker-status"
          role={imageBusy ? "status" : undefined}
        >
          {imageBusy && <span>{m("imageProcessing")}</span>}
          {attachments.length > 0 && (
            <span>{m("imageCount", { count: attachments.length })}</span>
          )}
        </div>
      )}
      {attachments.length > 0 && (
        <ul className="attachment-preview-list" aria-label={m("attachments")}>
          {attachments.map((item, index) => (
            <li className="attachment-preview" key={item.metadata.id}>
              {item.previewUrl ? (
                <img
                  src={item.previewUrl}
                  alt={`${m("attachments")} ${index + 1}`}
                  width={item.metadata.width}
                  height={item.metadata.height}
                  loading="lazy"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="attachment-preview-placeholder"
                >
                  ▧
                </span>
              )}
              <span className="attachment-preview-meta">
                {item.metadata.width}×{item.metadata.height} ·{" "}
                {item.metadata.mime}
              </span>
              <Button
                type="button"
                variant="subtle"
                aria-label={`${m("removeImage")} ${index + 1}`}
                onClick={() => removeImage(item)}
              >
                <X size={17} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <Modal.Root
      id="transaction-form"
      opened={open}
      keepMounted
      onClose={requestClose}
      size="xl"
      centered
      fullScreen={isMobileSurface}
      padding={isMobileSurface ? 12 : 20}
      transitionProps={{ duration: 0 }}
      closeOnEscape={!categoryOpen}
      trapFocus={!categoryOpen}
      returnFocus={false}
    >
      <Modal.Overlay data-slot="dialog-overlay" />
      <Modal.Content
        id="transaction-dialog"
        inert={categoryOpen}
        aria-hidden={categoryOpen || undefined}
        className={`transaction-dialog-panel ${isMobileSurface ? styles.mobile : ""}`}
      >
        <Modal.Header py={4}>
          <Modal.Title fw={650} fz="xl">
            {m(original ? "editTransaction" : "quickEntryTitle")}
          </Modal.Title>
          {isMobileSurface && (
            <span className={styles.compactAmount} aria-hidden="true" dir="ltr">
              {splitting ? formatMinorUnits(splitTotal.toString(), workspace.precision) : calculationDisplay || expression}
            </span>
          )}
          <ActionIcon
            id="close-transaction"
            size={48}
            variant="subtle"
            aria-label={m("closeMenu")}
            onClick={requestClose}
          >
            <X size={20} aria-hidden="true" />
          </ActionIcon>
        </Modal.Header>
        <Modal.Body className={styles.body!}>
          {original && (
            <p id="transaction-form-description" className="helper">
              {m("transactionLocalHelp")}
            </p>
          )}
          <div
            id="transaction-alert"
            className="form-alert"
            role="alert"
            tabIndex={-1}
          >
            {error}
          </div>
          <form
            id="transaction-form"
            className={styles.entryForm}
            noValidate
            onKeyDownCapture={handleCalculatorKeyDown}
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset
              disabled={mutation.isPending || imageBusy}
              className={styles.fields}
            >
              <label className="visually-hidden" htmlFor="transaction-type">
                {m("type")}
              </label>
              <NativeSelect
                tabIndex={-1}
                id="transaction-type"
                className="visually-hidden"
                name="type"
                value={draft.type}
                onChange={(e) => changeType(e.target.value as TransactionType)}
              >
                <option value="expense">{m("spending")}</option>
                <option value="income">{m("income")}</option>
              </NativeSelect>
              <div className={styles.switches}>
                <div
                  className={styles.types}
                  id="quick-type-switcher"
                  role="group"
                  aria-label={m("quickEntryType")}
                >
                  {(["expense", "income"] as const).map((type) => (
                    <Button
                      px={isMobileSurface ? 0 : 4}
                      key={type}
                      id={`quick-${type}`}
                      type="button"
                      variant={draft.type === type ? "filled" : "light"}
                      aria-pressed={draft.type === type}
                      onClick={() => changeType(type)}
                    >
                      {m(
                        type === "expense"
                          ? "quickEntryExpense"
                          : "quickEntryIncome",
                      )}
                    </Button>
                  ))}
                </div>
                <div className={styles.modes} role="group" aria-label={zh ? "记账方式" : "Entry mode"}>
                  <Button id="single-entry" px={isMobileSurface ? 0 : 4} variant={!splitting ? "light" : "subtle"}
                    aria-pressed={!splitting} onClick={() => selectMode(false)}>
                    {zh ? "单笔" : "Single"}
                  </Button>
                  <Button id="split-entry" px={isMobileSurface ? 0 : 4} variant={splitting ? "light" : "subtle"}
                    aria-label={m("splitEntry")} aria-pressed={splitting} onClick={() => selectMode(true)}>
                    {isMobileSurface ? m("splitShort") : m("splitEntry")}
                  </Button>
                </div>
              </div>
              {splitting && (
                <div className={styles.fields} role="group" aria-label={m("splitEntry")}>
                  {draft.splits.map((row, index) => (
                      <div key={index} className={styles.splitRow}>
                        <NativeSelect
                          id={`split-category-${index}`}
                          classNames={{ input: styles.choice! }}
                          label={`${m("category")} ${index + 1}`}
                          value={row.category}
                          required
                          onFocus={() => setActiveSplit(index)}
                          onChange={event => editSplit(index, { category: event.currentTarget.value })}
                          data={[
                            { value: "", label: m("chooseCategory") },
                            ...(snapshot.categories ?? [])
                              .filter(item => item.type === draft.type && item.deletedAt === null &&
                                (item.enabled || item.id === row.category))
                              .map(item => ({ value: item.id, label: item.name })),
                          ]}
                        />
                        <TextInput
                          id={`split-amount-${index}`}
                          label={`${m("amount")} ${index + 1}`}
                          inputMode={isMobileSurface ? "none" : "decimal"}
                          required
                          autoComplete="off"
                          classNames={{ input: styles.money! }}
                          value={calculatorOpen && !isMobileSurface && activeSplit === index
                            ? row.amount : row.expression ?? row.amount}
                          onFocus={() => setActiveSplit(index)}
                          onChange={event => editSplit(index, { amount: event.currentTarget.value, expression: undefined, display: undefined })}
                          onKeyDown={event => {
                            if (!event.defaultPrevented && event.key === "Enter" &&
                              !event.nativeEvent.isComposing && /[+\-*/×÷]/.test(row.expression ?? row.amount)) {
                              event.preventDefault();
                              pressCalculator("=");
                            }
                          }}
                        />
                        <ActionIcon size={48} variant="subtle" color="red"
                          aria-label={`${m("removeSplit")} ${index + 1}`}
                          onClick={() => updateSplits(draft.splits.filter((_, i) => i !== index), Math.max(index - 1, 0))}>
                          <X size={18} aria-hidden="true" />
                        </ActionIcon>
                      </div>
                  ))}
                  <Paper role="status" aria-atomic="true" withBorder p="sm" className={styles.subtotal!}>
                    <Text component="span" size="sm" c="dimmed">{m("splitSubtotal")}</Text>
                    <Text component="span" fw={600} size="xl" className={styles.value!}>
                      {formatMinorUnits(splitTotal.toString(), workspace.precision)}
                    </Text>
                  </Paper>
                  <Button id="add-split" variant="light" disabled={draft.splits.length >= 20} onClick={addSplit}>
                    {m("addSplit")}
                  </Button>
                </div>
              )}
              <div className={`quick-core-fields ${styles.core}`}>
                {!splitting && (<>
                <div className="field">
                  <Input.Label required htmlFor="transaction-amount">
                    {m("amount")}
                    {isMobileSurface && ` · ${workspace.currency}`}
                  </Input.Label>
                  <TextInput
                    data-autofocus={!categoryVisited || undefined}
                    classNames={{ input: styles.money! }}
                    id="transaction-amount"
                    name="amount"
                    inputMode={isMobileSurface ? "none" : "decimal"}
                    autoComplete="off"
                    required
                    value={
                      isMobileSurface
                        ? calculationDisplay || expression
                        : calculatorOpen ? draft.amount : expression
                    }
                    onChange={(e) => changeAmount(e.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.defaultPrevented ||
                        event.key !== "Enter" ||
                        event.nativeEvent.isComposing ||
                        !/[+\-*/×÷]/.test(expression)
                      )
                        return;
                      event.preventDefault();
                      pressCalculator("=");
                    }}
                    error={errorField === "amount"}
                    aria-errormessage={errorField === "amount" ? "transaction-alert" : undefined}
                    attributes={{ input: { "aria-describedby": errorField === "amount"
                      ? "amount-helper transaction-alert" : "amount-helper" } }}
                  />
                  <span
                    id="amount-helper"
                    className={isMobileSurface ? "visually-hidden" : "helper"}
                  >
                    {m("amountHelp", {
                      currency:
                        workspace.currency === "CNY"
                          ? m("currencyCny")
                          : workspace.currency,
                      precision: workspace.precision,
                    })}
                  </span>
                </div>
                <div className="field">
                  <Input.Label required htmlFor="choose-category">{m("category")}</Input.Label>
                  <input
                    id="transaction-category"
                    name="category"
                    type="hidden"
                    value={categoryDisplay}
                    readOnly
                  />
                  <div className={`category-control ${styles.categories}`}>
                    {isMobileSurface && (
                      <div
                        className="mobile-category-grid"
                        role="group"
                        aria-label={m("category")}
                      >
                        {quickCategories.map((category) => (
                          <Button
                            key={category.id}
                            px={4}
                            fz="sm"
                            h="auto"
                            mih={48}
                            miw={0}
                            type="button"
                            variant={
                              draft.category === category.id
                                ? "filled"
                                : "default"
                            }
                            aria-pressed={draft.category === category.id}
                            onClick={() => {
                              change("category", category.id);
                              // On short screens the fixed footer can hide the
                              // bottom row. Leave an already visible grid still.
                              keypad.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
                            }}
                          >
                            <span className={styles.value!}>
                              {category.name}
                            </span>
                          </Button>
                        ))}
                      </div>
                    )}
                    <Button
                      id="choose-category"
                      h="auto"
                      mih={48}
                      miw={0}
                      data-autofocus={categoryVisited || undefined}
                      type="button"
                      variant="outline"
                      fullWidth
                      px={4}
                      aria-haspopup="dialog"
                      aria-expanded={categoryOpen}
                      aria-controls="category-dialog"
                      aria-invalid={errorField === "category"}
                      aria-required="true"
                      aria-describedby={
                        errorField === "category"
                          ? "transaction-alert category-helper"
                          : "category-helper"
                      }
                      onClick={() => {
                        setCategorySearch("");
                        setCategoryVisited(true);
                        setCategoryOpen(true);
                      }}
                    >
                      <span className={styles.value!}>
                        {isMobileSurface
                          ? m("moreCategories")
                          : categoryDisplay || m("categoryPlaceholder")}
                      </span>
                      {!isMobileSurface && <ChevronDown size={17} aria-hidden="true" />}
                    </Button>
                  </div>
                  <span
                    id="category-helper"
                    className={
                      isMobileSurface && selectedCategory?.enabled !== false
                        ? "visually-hidden"
                        : "helper"
                    }
                  >
                    {selectedCategory?.enabled === false
                      ? `${isMobileSurface ? `${categoryDisplay} · ` : ""}${m("categoryDisabledEditing")}`
                      : isMobileSurface
                        ? categoryDisplay
                        : m("categoryPickerHelp")}
                  </span>
                </div>
                </>)}
                <TransactionDate
                  id="transaction-date"
                  selectionOnly
                  name="date"
                  label={m("date")}
                  required
                  value={draft.date}
                  error={errorField === "date"}
                  feedback="transaction-alert"
                  onChange={(value) => change("date", value)}
                />
              </div>
              {(!original || original.financeHeadId) && activeAccounts.length > 0 && (
                <NativeSelect
                  id="transaction-account"
                  classNames={{ input: styles.choice! }}
                  label={zh ? "资金账户" : "Funding account"}
                  value={accountId}
                  disabled={attachments.length > 0}
                  description={accountId || attachments.length
                    ? zh ? "关联账户的记录暂不支持图片。" : "Images are unavailable for account entries."
                    : undefined}
                  onChange={event => setAccountId(event.currentTarget.value)}
                  data={[
                    ...(!original ? [{ value: "", label: zh ? "不关联账户" : "No account" }] : []),
                    ...activeAccounts.map(account => ({ value: account.id, label: account.name })),
                  ]}
                />
              )}
              {!isMobileSurface && (
                <div className="calculator" aria-label={m("calculator")}>
                  <Button
                    className="calculator-title"
                    fullWidth
                    variant="light"
                    aria-expanded={calculatorOpen}
                    aria-controls="calculator-panel"
                    onClick={() => setCalculatorOpen((value) => !value)}
                  >
                    <Calculator size={17} aria-hidden="true" />
                    <span>{m("calculator")}</span>
                  </Button>
                  <div id="calculator-panel" hidden={!calculatorOpen}>
                    {calculatorTarget}
                    <Paper
                      className="calculator-display"
                      withBorder
                      p="sm"
                      mt="xs"
                      role="status"
                      aria-live="polite"
                    >
                      <Text
                        ff="monospace"
                        fz={24}
                        fw={600}
                        ta="right"
                        className={styles.value!}
                      >
                        {calculatorDisplayValue}
                      </Text>
                    </Paper>
                    <p className="helper">{m("calculatorHelp")}</p>
                    {calculatorControls()}
                  </div>
                </div>
              )}
              {!isMobileSurface && (
                <div>
                  <Button
                    id="save-transaction"
                    fullWidth
                    loading={mutation.isPending}
                    type="submit"
                    disabled={imageBusy || mutation.isPending}
                  >
                    {m(
                      mutation.isPending
                        ? "saving"
                        : original
                          ? "saveChanges"
                          : "saveTransaction",
                    )}
                  </Button>
                </div>
              )}
              {isMobileSurface && (
                <div className="calculator" aria-label={m("calculator")}>
                  {calculatorTarget}
                  {splitting && <Text role="status" ta="right" className={styles.value!}>{calculatorDisplayValue}</Text>}
                  {calculatorControls()}
                </div>
              )}
              <Button
                id="transaction-advanced-toggle"
                variant="subtle"
                rightSection={<ChevronDown size={16} />}
                aria-expanded={advancedOpen}
                aria-controls="transaction-advanced-details"
                onClick={() => setAdvancedOpen((value) => !value)}
              >
                {m("moreDetails")}
              </Button>
              <div id="transaction-advanced-details" hidden={!advancedOpen}>
                <p className="helper">{m("moreDetailsHelp")}</p>
                <div className="form-grid">
                  <Field
                    id="transaction-merchant"
                    name="merchant"
                    label={m("merchant")}
                    maxLength={160}
                    value={draft.merchant}
                    onChange={(e) => change("merchant", e.target.value)}
                  />
                  <Field
                    id="transaction-payment"
                    name="payment"
                    label={m("paymentMethod")}
                    maxLength={120}
                    placeholder={m("paymentPlaceholder")}
                    value={draft.payment}
                    onChange={(e) => change("payment", e.target.value)}
                  />
                  <div className="field full">
                    <label htmlFor="transaction-notes">{m("notes")}</label>
                    <Textarea
                      id="transaction-notes"
                      name="notes"
                      maxLength={2000}
                      value={draft.notes}
                      onChange={(e) => change("notes", e.target.value)}
                    />
                  </div>
                </div>
                {isMobileSurface && !accountId && attachmentPicker}
              </div>
              {!isMobileSurface && !accountId && attachmentPicker}
            </fieldset>
            {original && (
              <Button
                id="cancel-edit"
                type="button"
                variant="outline"
                onClick={requestClose}
              >
                {m("cancel")}
              </Button>
            )}
          </form>
          {isMobileSurface && (
            <div className={styles.footer}>
              <Button
                id="save-transaction"
                fullWidth
                loading={mutation.isPending}
                type="submit"
                form="transaction-form"
                disabled={imageBusy || mutation.isPending}
              >
                {m(
                  mutation.isPending
                    ? "saving"
                    : original
                      ? "saveChanges"
                      : "saveTransaction",
                )}
              </Button>
            </div>
          )}
        </Modal.Body>
      </Modal.Content>
      <Modal.Root
        id="category-dialog"
        opened={open && categoryOpen}
        onClose={() => setCategoryOpen(false)}
        centered
        transitionProps={{ duration: 0 }}
        zIndex={220}
        returnFocus={false}
      >
        <Modal.Overlay />
        <Modal.Content id="category-dialog">
          <Modal.Header>
            <Modal.Title fw={650} fz="lg">
              {m("categoryPickerTitle")}
            </Modal.Title>
            <Button
              id="close-category"
              variant="subtle"
              data-autofocus={isMobileSurface || undefined}
              onClick={() => setCategoryOpen(false)}
            >
              {m("closeMenu")}
            </Button>
          </Modal.Header>
          <Modal.Body>
            {!isMobileSurface && (
              <p className="helper">{m("categoryPickerHelp")}</p>
            )}
            <TextInput
              leftSection={<Search size={17} aria-hidden="true" />}
              data-autofocus={!isMobileSurface || undefined}
              id="category-search"
              value={categorySearch}
              onChange={(event) => setCategorySearch(event.target.value)}
              placeholder={m("categorySearchPlaceholder")}
              autoComplete="off"
              aria-label={m("categorySearchPlaceholder")}
            />
            <div id="category-options" className={styles.options} role="list">
              {categories.filter((category) =>
                category.name
                  .toLocaleLowerCase()
                  .includes(categorySearch.trim().toLocaleLowerCase()),
              ).length === 0 ? (
                <p className="empty-state">
                  {categories.length === 0
                    ? m("noSavedCategories")
                    : m("categorySearchEmpty")}
                  {categories.length === 0 && (
                    <>
                      {" "}
                      <a href="/settings/categories">{m("manageCategories")}</a>
                    </>
                  )}
                </p>
              ) : (
                categories
                  .filter((category) =>
                    category.name
                      .toLocaleLowerCase()
                      .includes(categorySearch.trim().toLocaleLowerCase()),
                  )
                  .map((category) => (
                    <div role="listitem" key={category.id}>
                      <Button
                        type="button"
                        variant="outline"
                        className="category-option"
                        h="auto"
                        mih={48}
                        miw={0}
                        fullWidth
                        px={8}
                        onClick={() => {
                          change("category", category.id);
                          setCategoryOpen(false);
                        }}
                      >
                        <span className={styles.value!}>{category.name}</span>
                      </Button>
                    </div>
                  ))
              )}
            </div>
          </Modal.Body>
        </Modal.Content>
      </Modal.Root>
    </Modal.Root>
  );
}
