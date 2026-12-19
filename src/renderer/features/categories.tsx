import { useEffect, useRef, useState, type FormEvent } from "react";
import type { TransactionType } from "../../shared/domain";
import type {
  CategoryDefinition,
  CategoryUsage,
} from "../../shared/category-catalog";
import { formatDate, formatMoney } from "../i18n";
import { useApp, queryClient, snapshotOptions } from "../data/local";
import {
  Alert,
  Button,
  Checkbox,
  Group,
  NativeSelect,
  Stack,
  Modal,
  Text,
} from "@mantine/core";
import styles from "./management.module.css";
import { Field } from "../components/form";
import { getClientSurface } from "../client-surface";
function errorCode(error: unknown): string {
  return error instanceof Error
    ? (/LUNA_ERROR:([a-z-]+)/.exec(error.message)?.[1] ?? "")
    : "";
}

export function Categories() {
  const app = useApp();
  const mobile = getClientSurface() === "mobile";
  const Title = getClientSurface() === "web" ? "h1" : "h2";
  const categories = (app.snapshot.categories ?? []).filter(
    (category) => category.deletedAt === null,
  );
  const [name, setName] = useState("");
  const [type, setType] = useState<TransactionType>("expense");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [usageCategory, setUsageCategory] = useState<CategoryDefinition | null>(
    null,
  );
  const [usage, setUsage] = useState<CategoryUsage[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [batchTarget, setBatchTarget] = useState("");
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageFailed, setUsageFailed] = useState(false);
  const usageTrigger = useRef<HTMLElement | null>(null);
  const usageRequest = useRef(0);
  const usageSource = useRef<string | null>(null);
  const usageHeadIds = useRef<string[]>([]);
  const usageDeletionConfirmed = useRef(false);
  const [creating, setCreating] = useState(!mobile);
  const [managed, setManaged] = useState<string | null>(null);
  function closeUsage() {
    usageRequest.current++;
    usageSource.current = null;
    setUsageCategory(null);
  }
  useEffect(
    () => () => {
      usageRequest.current++;
      usageSource.current = null;
    },
    [],
  );
  useEffect(() => {
    if (!usageCategory) return;
    const back = (event: Event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (!busy) closeUsage();
    };
    window.addEventListener("luna:navigate-back", back, true);
    return () => window.removeEventListener("luna:navigate-back", back, true);
  }, [usageCategory, busy]);

  const write = async (action: () => Promise<unknown>, success: string) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      await action();
      try {
        await app.refresh();
      } catch {
        app.announce(app.message("savedRefreshFailed"));
        return false;
      }
      app.announce(success);
      return true;
    } catch (cause) {
      setError(app.errorMessage(cause));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openUsage = async (
    category: CategoryDefinition,
    deletionConfirmed = false,
  ) => {
    const request = ++usageRequest.current;
    usageSource.current = category.id;
    usageHeadIds.current = [...(app.snapshot.categoryHeadIds ?? [])];
    usageDeletionConfirmed.current = deletionConfirmed;
    const current = () =>
      request === usageRequest.current && usageSource.current === category.id;
    if (usageCategory === null)
      usageTrigger.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    setUsageCategory(category);
    setUsage([]);
    setSelected(new Set());
    setTargets({});
    setBatchTarget("");
    setError("");
    setUsageLoading(true);
    setUsageFailed(false);
    try {
      const rows = await window.lunaLedger.getCategoryUsage(category.id);
      if (current()) setUsage(rows);
    } catch (cause) {
      if (current()) {
        setUsageFailed(true);
        setError(app.errorMessage(cause));
      }
    } finally {
      if (current()) setUsageLoading(false);
    }
  };

  const targetCategories =
    usageCategory === null
      ? []
      : categories.filter(
          (category) =>
            category.id !== usageCategory.id &&
            category.type === usageCategory.type &&
            category.enabled,
        );

  const submitCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const created = await write(
      () =>
        window.lunaLedger.createCategory(
          { type, name },
          app.snapshot.categoryHeadIds,
        ),
      app.message("categoryCreated"),
    );
    if (created) {
      setName("");
      if (!mobile) setType("expense");
    }
  };

  const rename = async (category: CategoryDefinition) => {
    const next = window.prompt(app.message("categoryName"), category.name);
    if (next === null || next.trim() === "" || next.trim() === category.name)
      return;
    await write(
      () =>
        window.lunaLedger.updateCategory(
          category.id,
          { name: next.trim() },
          app.snapshot.categoryHeadIds,
        ),
      app.message("categoryUpdated"),
    );
  };

  const toggle = (category: CategoryDefinition) =>
    void write(
      () =>
        window.lunaLedger.updateCategory(
          category.id,
          { enabled: !category.enabled },
          app.snapshot.categoryHeadIds,
        ),
      app.message("categoryUpdated"),
    );

  const remove = async (category: CategoryDefinition) => {
    if (
      !window.confirm(
        app.message("deleteCategoryConfirm", { name: category.name }),
      )
    )
      return;
    try {
      await window.lunaLedger.deleteCategory(
        category.id,
        app.snapshot.categoryHeadIds,
      );
      await app.refresh();
      app.announce(app.message("categoryDeleted"));
    } catch (cause) {
      if (errorCode(cause) === "category-in-use") {
        await openUsage(category, true);
      } else {
        setError(app.errorMessage(cause));
      }
    }
  };

  const toggleSelected = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const replace = async (ids: string[], target: string) => {
    if (usageCategory === null || ids.length === 0 || target === "") return;
    const category = usageCategory;
    const request = usageRequest.current;
    const current = () =>
      request === usageRequest.current && usageSource.current === category.id;
    const rows = usage.filter((row) => ids.includes(row.transactionId));
    const revisions = Object.fromEntries(
      rows.map((row) => [row.transactionId, row.revision]),
    );
    const done = await write(
      () =>
        window.lunaLedger.reassignCategory({
          sourceCategoryId: category.id,
          targetCategoryId: target,
          transactionIds: ids,
          expectedRevisions: revisions,
          financeHeads: Object.fromEntries(rows.flatMap(row =>
            row.financeHeadId ? [[row.transactionId, row.financeHeadId]] : [])),
          expectedHeadIds: [...usageHeadIds.current],
        }),
      app.message("categoryReassigned"),
    );
    if (done && current()) {
      // Reobserve only after our successful write and explicit snapshot refresh;
      // unrelated background renders cannot upgrade a usage draft's token.
      const fresh = queryClient.getQueryData(
        snapshotOptions(app.month, app.scope).queryKey,
      );
      if (fresh) usageHeadIds.current = [...(fresh.categoryHeadIds ?? [])];
      setUsageLoading(true);
      setSelected(new Set());
      setTargets({});
      setBatchTarget("");
      try {
        const rows = await window.lunaLedger.getCategoryUsage(category.id);
        if (current()) setUsage(rows);
      } catch (cause) {
        if (current()) {
          setUsageFailed(true);
          setError(app.errorMessage(cause));
        }
      } finally {
        if (current()) setUsageLoading(false);
      }
    }
  };

  const deleteAfterUsage = async () => {
    if (usageCategory === null || usage.length > 0) return;
    const category = usageCategory;
    if (!usageDeletionConfirmed.current) {
      if (
        !window.confirm(
          app.message("deleteCategoryConfirm", { name: category.name }),
        )
      )
        return;
      usageDeletionConfirmed.current = true;
    }
    const done = await write(
      () =>
        window.lunaLedger.deleteCategory(category.id, [
          ...usageHeadIds.current,
        ]),
      app.message("categoryDeleted"),
    );
    if (done) closeUsage();
  };

  const renderGroup = (groupType: TransactionType) => {
    const group = categories.filter((category) => category.type === groupType);
    return (
      <section aria-labelledby={`category-group-${groupType}`}>
        {mobile && (
          <h3 id={`category-group-${groupType}`} className="visually-hidden">
            {app.message(groupType === "expense" ? "spending" : "income")}
          </h3>
        )}
        {!mobile && (
          <h3 id={`category-group-${groupType}`}>
            {app.message(groupType === "expense" ? "spending" : "income")}
          </h3>
        )}
        {group.length === 0 ? (
          <p>{app.message("noSavedCategories")}</p>
        ) : (
          <div>
            {group.map((category) => (
              <article
                className={`category-settings-item ${styles.row}${category.enabled ? "" : " is-disabled"}`}
                key={category.id}
                data-category-id={category.id}
              >
                <div>
                  <strong>{category.name}</strong>
                  <Text size="sm" c="dimmed">
                    {app.message(category.enabled ? "enabled" : "disabled")}
                  </Text>
                </div>
                {mobile && (
                  <>
                    <Button
                      variant="light"
                      aria-expanded={managed === category.id}
                      onClick={() =>
                        setManaged(managed === category.id ? null : category.id)
                      }
                      aria-label={app.message("manageCategory", {
                        name: category.name,
                      })}
                    >
                      {app.message("manageCategoryAction")}
                    </Button>
                    {managed === category.id && (
                      <Group w="100%" gap="xs">
                        <Button
                          type="button"
                          variant="subtle"
                          onClick={() => void rename(category)}
                          disabled={busy}
                        >
                          {app.message("renameCategory")}
                        </Button>
                        <Button
                          type="button"
                          variant="subtle"
                          onClick={() => toggle(category)}
                          disabled={busy}
                        >
                          {app.message(
                            category.enabled
                              ? "disableCategory"
                              : "enableCategory",
                          )}
                        </Button>
                        <Button
                          id={`category-open-usage-${category.id}`}
                          type="button"
                          variant="subtle"
                          onClick={() => void openUsage(category)}
                          disabled={busy}
                        >
                          {app.message("categoryUsageAction")}
                        </Button>
                        <Button
                          type="button"
                          variant="subtle"
                          color="red"
                          onClick={() => void remove(category)}
                          disabled={busy}
                        >
                          {app.message("deleteCategory")}
                        </Button>
                      </Group>
                    )}
                  </>
                )}
                {!mobile && (
                  <Group gap="xs">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => rename(category)}
                      disabled={busy}
                    >
                      {app.message("renameCategory")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => toggle(category)}
                      disabled={busy}
                    >
                      {app.message(
                        category.enabled ? "disableCategory" : "enableCategory",
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="subtle"
                      color="red"
                      onClick={() => void remove(category)}
                      disabled={busy}
                    >
                      {app.message("deleteCategory")}
                    </Button>
                  </Group>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    );
  };

  return (
    <section className={styles.page} aria-labelledby="categories-title">
      <div>
        <div>
          {!mobile && <span>{app.message("settingsTitle")}</span>}
          <Title id="categories-title">{app.message("categoriesTitle")}</Title>
          {!mobile && <p>{app.message("categoriesHelp")}</p>}
        </div>
      </div>
      {error && !usageCategory && <Alert color="red">{error}</Alert>}
      {mobile && (
        <Group grow aria-label={app.message("categoryType")}>
          {(["expense", "income"] as const).map((value) => (
            <Button
              key={value}
              id={`category-tab-${value}`}
              type="button"
              variant={type === value ? "filled" : "outline"}
              aria-pressed={type === value}
              disabled={busy}
              onClick={() => {
                setManaged(null);
                setType(value);
              }}
            >
              {app.message(value === "expense" ? "spending" : "income")}
            </Button>
          ))}
        </Group>
      )}
      <div id="category-create-details">
        {mobile && (
          <Button
            variant="light"
            aria-expanded={creating}
            aria-controls="category-create-form"
            onClick={() => setCreating(!creating)}
          >
            {app.message("addCategory")}
          </Button>
        )}
        <form
          id="category-create-form"
          hidden={!creating}
          onSubmit={(event) => void submitCategory(event)}
        >
          <div className={styles.grid}>
            <Field
              id="category-name"
              name="name"
              label={app.message("categoryName")}
              placeholder={app.message("categoryNamePlaceholder")}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              required
            />
            {!mobile && (
              <NativeSelect
                size="lg"
                label={app.message("categoryType")}
                id="category-type"
                value={type}
                onChange={(event) =>
                  setType(event.target.value as TransactionType)
                }
              >
                <option value="expense">{app.message("spending")}</option>
                <option value="income">{app.message("income")}</option>
              </NativeSelect>
            )}
            <Button
              id="save-category"
              type="submit"
              disabled={busy || name.trim() === ""}
            >
              {app.message("addCategory")}
            </Button>
          </div>
        </form>
      </div>
      <div className={styles.columns}>
        {mobile ? (
          renderGroup(type)
        ) : (
          <>
            {renderGroup("expense")}
            {renderGroup("income")}
          </>
        )}
      </div>
      <Modal
        opened={usageCategory !== null}
        onClose={() => {
          if (!busy) closeUsage();
        }}
        withCloseButton={false}
        title={
          <span id="category-usage-title">
            {app.message("categoryUsageTitle")}
          </span>
        }
        returnFocus={false}
        onExitTransitionEnd={() => {
          queueMicrotask(() =>
            (usageTrigger.current?.isConnected
              ? usageTrigger.current
              : (document.getElementById(`category-tab-${type}`) ??
                document.getElementById("category-name"))
            )?.focus({ preventScroll: true }),
          );
        }}
      >
        <Stack id="category-usage-dialog">
          <p>{app.message("categoryUsageHelp")}</p>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={closeUsage}
          >
            {app.message("closeMenu")}
          </Button>

          <div className="form-alert">
            {error && <Alert color="red">{error}</Alert>}
          </div>
          {usageLoading ? (
            <p role="status">{app.message("loadingCategoryUsage")}</p>
          ) : usageFailed ? (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                usageCategory &&
                void openUsage(usageCategory, usageDeletionConfirmed.current)
              }
            >
              {app.message("tryAgain")}
            </Button>
          ) : (
            <>
              <p>
                {app.message(
                  usage.length === 1
                    ? "categoryUsageCountSingular"
                    : "categoryUsageCount",
                  { count: usage.length },
                )}
              </p>
              {usage.length === 0 ? (
                <>
                  <p>{app.message("noCategoryUsage")}</p>
                  <Button
                    type="button"
                    onClick={() => void deleteAfterUsage()}
                    disabled={busy}
                  >
                    {app.message("deleteCategory")}
                  </Button>
                </>
              ) : (
                <>
                  <div className={`category-usage-toolbar ${styles.group}`}>
                    <Checkbox
                      mih={44}
                      size="md"
                      label={app.message("selectAll")}
                      id="category-usage-select-all"

                      checked={selected.size === usage.length}
                      onChange={(event) =>
                        setSelected(
                          event.target.checked
                            ? new Set(usage.map((row) => row.transactionId))
                            : new Set(),
                        )
                      }
                    />
                    <NativeSelect
                      size="lg"
                      id="category-batch-target"
                      aria-label={app.message("selectTargetCategory")}
                      value={batchTarget}
                      onChange={(event) => setBatchTarget(event.target.value)}
                    >
                      <option value="">
                        {app.message("selectTargetCategory")}
                      </option>
                      {targetCategories.map((category) => (
                        <option value={category.id} key={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </NativeSelect>
                    <Button
                      type="button"
                      onClick={() => void replace([...selected], batchTarget)}
                      disabled={
                        busy || selected.size === 0 || batchTarget === ""
                      }
                    >
                      {app.message("replaceSelected")}
                    </Button>
                  </div>
                  <ul className={styles.list}>
                    {usage.map((row) => {
                      const target = targets[row.transactionId] ?? "";
                      return (
                        <li
                          key={row.transactionId}
                          className={`category-usage-row ${styles.group}`}
                        >
                          <Checkbox
                            mih={44}
                            size="md"
                            label={
                              <span>
                                <strong>
                                  {formatDate(app.locale, row.date)}
                                </strong>
                                <br />
                                <Text component="span" size="sm">
                                  {row.merchant ||
                                    row.notes ||
                                    app.message("emptyValue")}{" "}
                                  ·{" "}
                                  {formatMoney(
                                    app.locale,
                                    row.sourceAmountMinor,
                                    app.snapshot.workspace?.currency ?? "CNY",
                                    app.snapshot.workspace?.precision ?? 2,
                                  )}
                                </Text>
                              </span>
                            }
                            id={`category-usage-${row.transactionId}`}

                            checked={selected.has(row.transactionId)}
                            onChange={() => toggleSelected(row.transactionId)}
                          />
                          <NativeSelect
                            size="lg"
                            aria-label={app.message("selectTargetCategory")}
                            value={target}
                            onChange={(event) =>
                              setTargets((current) => ({
                                ...current,
                                [row.transactionId]: event.target.value,
                              }))
                            }
                          >
                            <option value="">
                              {app.message("selectTargetCategory")}
                            </option>
                            {targetCategories.map((category) => (
                              <option value={category.id} key={category.id}>
                                {category.name}
                              </option>
                            ))}
                          </NativeSelect>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              void replace([row.transactionId], target)
                            }
                            disabled={busy || target === ""}
                          >
                            {app.message("replaceSelected")}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </>
          )}
        </Stack>
      </Modal>
    </section>
  );
}
