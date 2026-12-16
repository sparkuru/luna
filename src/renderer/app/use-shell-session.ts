import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ServerStatus } from "../../shared/server-api";
import type { AppSnapshot } from "../../shared/domain";
import type { RendererSettings } from "../../shared/settings";
import type { Entry } from "../features/entry";
import { t, type MessageKey } from "../i18n";
import {
  queryClient,
  settingsOptions,
  snapshotOptions,
  localKeys,
  scopedRead,
} from "../data/local";

export function useShellSession(month: string) {
  const server = window.lunaLedger.server;
  const hostStatus = useQuery({
    queryKey: ["host-status"],
    queryFn: () => server!.status(),
    enabled: !!server,
  });
  const serverStatus = hostStatus.data ?? null;
  const profilesQuery = useQuery({
    queryKey: ["server-safe", "local-profiles"],
    queryFn: () => server!.profiles(),
    enabled: !!server && !!serverStatus,
    staleTime: 0,
  });
  const scope = {
    profileId: serverStatus?.profile.id ?? "legacy-local",
    generation: serverStatus?.generation ?? 0,
  };
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const [serverBusy, setServerBusy] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [showStartupPicker, setShowStartupPicker] = useState<boolean | null>(
    server ? null : false,
  );
  const [serverError, setServerError] = useState<unknown>();
  const actionRunning = useRef(false);
  const previous = useRef<{
    profile: string;
    snapshot?: AppSnapshot;
    settings?: RendererSettings;
  }>({ profile: scope.profileId });
  // A host transition may change generation within a profile. Keep its draft
  // mounted while scoped queries refresh, but never reuse another profile.
  if (previous.current.profile !== scope.profileId)
    previous.current = { profile: scope.profileId };
  const ready = (!server || !!serverStatus) && !switching && !serverBusy;
  const settingsQuery = useQuery({
    ...settingsOptions(scope),
    enabled: ready,
    ...(previous.current.settings
      ? { placeholderData: previous.current.settings }
      : {}),
  });
  const snapshotQuery = useQuery({
    ...snapshotOptions(month, scope),
    enabled: ready,
    // Keep the application chrome mounted while a new month is read. The
    // page content checks `isPlaceholderData` below so an old snapshot can
    // never be presented as the newly selected month.
    ...(previous.current.snapshot
      ? { placeholderData: previous.current.snapshot }
      : {}),
  });
  if (settingsQuery.data) previous.current.settings = settingsQuery.data;
  if (snapshotQuery.data && !snapshotQuery.isPlaceholderData) {
    previous.current.snapshot = snapshotQuery.data;
  }
  const settings = settingsQuery.data;
  const queriedSnapshot = snapshotQuery.data;
  const snapshot =
    queriedSnapshot !== undefined &&
    (queriedSnapshot.workspace === null ||
      queriedSnapshot.summary?.month === month)
      ? queriedSnapshot
      : undefined;
  const cachedSnapshot = previous.current.snapshot;
  const snapshotForContext =
    snapshot ??
    (cachedSnapshot === undefined
      ? undefined
      : {
          ...cachedSnapshot,
          // A month transition must never display records or totals from the
          // previous query while the selected month's snapshot is loading.
          transactions: [],
          summary: null,
        });
  const locale = settings?.locale ?? "zh-CN";
  const m = (
    key: MessageKey,
    params: Readonly<Record<string, string | number>> = {},
  ) => t(locale, key, params);
  const [announcement, setAnnouncement] = useState("");
  const [reveals, setReveals] = useState<{
    profile: string;
    hidden: boolean;
    values: boolean[];
  }>();
  const hidden = settings?.hideSensitiveAmountsByDefault ?? true;
  const visibility =
    reveals?.profile === scope.profileId && reveals.hidden === hidden
      ? reveals.values
      : [!hidden, !hidden, !hidden];
  const toggle = (index: number) =>
    setReveals({
      profile: scope.profileId,
      hidden,
      values: visibility.map((value, i) => (i === index ? !value : value)),
    });
  const [entry, setEntry] = useState<Entry | null>(null);
  const [entryOpen, setEntryOpen] = useState(false);
  // Successful saves unmount the editor, so only the shell can return focus.
  const savedOpener = useRef<string | null>(null);
  useEffect(() => {
    if (entryOpen || savedOpener.current === null) return;
    const opener = document.getElementById(savedOpener.current);
    savedOpener.current = null;
    const target = opener?.getClientRects().length ? opener : document.getElementById("primary-record");
    target?.focus({ preventScroll: true });
  }, [entryOpen]);
  const [entryKey, setEntryKey] = useState(0);
  const dirty = useRef(new Set<string>());
  const [hasDirty, setHasDirty] = useState(false);
  const setDirty = useCallback((key: string, value: boolean) => {
    if (value) dirty.current.add(key);
    else dirty.current.delete(key);
    setHasDirty(dirty.current.size > 0);
  }, []);
  useEffect(() => {
    if (!announcement) return;
    const timeout = window.setTimeout(() => setAnnouncement(""), 4500);
    return () => window.clearTimeout(timeout);
  }, [announcement]);
  useEffect(() => {
    setReveals(undefined);
  }, [scope.profileId, hidden]);
  useEffect(() => {
    if (showStartupPicker !== null) return;
    if (profilesQuery.error !== null) {
      setShowStartupPicker(false);
      return;
    }
    if (profilesQuery.data === undefined || snapshot === undefined) return;
    setShowStartupPicker(profilesQuery.data.length > 1);
  }, [profilesQuery.data, profilesQuery.error, showStartupPicker, snapshot]);
  const refresh = useCallback(async () => {
    const currentScope = scopeRef.current;
    await scopedRead(currentScope, async () => undefined);
    await queryClient.invalidateQueries({
      queryKey: localKeys(currentScope).root,
      refetchType: "none",
    });
    await Promise.all([
      queryClient.fetchQuery({
        ...snapshotOptions(month, currentScope),
        staleTime: 0,
      }),
      queryClient.fetchQuery({
        ...settingsOptions(currentScope),
        staleTime: 0,
      }),
      ...(server
        ? [
            queryClient.fetchQuery({
              queryKey: ["host-status"],
              queryFn: () => server.status(),
              staleTime: 0,
            }),
          ]
        : []),
    ]);
  }, [month, server]);
  const updateSettings = useCallback(
    (next: RendererSettings) => {
      if (
        scopeRef.current.profileId !== scope.profileId ||
        scopeRef.current.generation !== scope.generation
      )
        return;
      void queryClient.cancelQueries({
        queryKey: localKeys(scope).settings,
        exact: true,
      });
      queryClient.setQueryData(localKeys(scope).settings, next);
    },
    [scope.profileId, scope.generation],
  );
  const runServer = async (
    action: () => Promise<ServerStatus>,
    switchProfile = false,
  ): Promise<boolean> => {
    if (actionRunning.current) return false;
    if (
      switchProfile &&
      dirty.current.size &&
      !window.confirm(m("discardDraft"))
    )
      return false;
    actionRunning.current = true;
    setServerBusy(true);
    setServerError(undefined);
    if (switchProfile) {
      dirty.current.clear();
      setHasDirty(false);
      setEntry(null);
      setEntryOpen(false);
      setSwitching(true);
      previous.current = { profile: "" };
    }
    await queryClient.cancelQueries();
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== "host-status",
    });
    let success = false;
    try {
      const result = await action();
      scopeRef.current = {
        profileId: result.profile.id,
        generation: result.generation,
      };
      if (result.profile.id !== scope.profileId) setAnnouncement("");
      queryClient.setQueryData(["host-status"], result);
      success = true;
      try {
        // A sync can merge into SQLite without changing the React query object.
        // Read the committed graph again before reporting the action complete.
        await refresh();
      } catch (error) {
        setServerError(error);
      }
    } catch (error) {
      setServerError(error);
      try {
        queryClient.setQueryData(["host-status"], await server!.status());
      } catch {
        /* Keep local recovery available. */
      }
    } finally {
      document
        .querySelectorAll<HTMLInputElement>('input[type="password"]')
        .forEach((input) => {
          input.value = "";
        });
      actionRunning.current = false;
      setServerBusy(false);
      setSwitching(false);
      void queryClient.invalidateQueries({ queryKey: ["local"] });
      void queryClient.invalidateQueries({ queryKey: ["server-safe"] });
    }
    return success;
  };
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const changed = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (disposed || actionRunning.current) return;
        if (queryClient.isMutating()) {
          changed();
          return;
        }
        void (async () => {
          const next = server ? await server.status() : null;
          if (disposed || actionRunning.current) return;
          if (
            next &&
            (next.profile.id !== scope.profileId ||
              next.generation !== scope.generation)
          ) {
            await queryClient.cancelQueries({ queryKey: ["local"] });
            queryClient.removeQueries({ queryKey: ["local"] });
            queryClient.removeQueries({ queryKey: ["server-safe"] });
          }
          if (next && next.profile.id !== scope.profileId) {
            setEntry(null);
            setEntryOpen(false);
            dirty.current.clear();
            setHasDirty(false);
            setAnnouncement("");
          }
          if (next) {
            scopeRef.current = {
              profileId: next.profile.id,
              generation: next.generation,
            };
            queryClient.setQueryData(["host-status"], next);
          }
          await refresh();
        })().catch((error) => {
          if (!disposed) setServerError(error);
        });
      }, 75);
    };
    const unsubscribe = window.lunaLedger.onChange?.(changed);
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      unsubscribe?.();
    };
  }, [refresh, server, scope.profileId, scope.generation]);
  const openEntry = (next: Entry) => {
    if (
      entry &&
      dirty.current.has("entry") &&
      entry.transaction?.id === next.transaction?.id &&
      entry.type === next.type
    ) {
      setEntryOpen(true);
      return;
    }
    if (
      entry &&
      dirty.current.has("entry") &&
      !window.confirm(m("discardDraft"))
    )
      return;
    setEntry(next);
    setEntryKey((key) => key + 1);
    setEntryOpen(true);
  };
  return {
    server,
    hostStatus,
    serverStatus,
    profilesQuery,
    scope,
    serverBusy,
    switching,
    showStartupPicker,
    setShowStartupPicker,
    serverError,
    settingsQuery,
    snapshotQuery,
    settings,
    snapshot,
    snapshotForContext,
    locale,
    m,
    announcement,
    visibility,
    toggle,
    entry,
    entryOpen,
    entryKey,
    hasDirty,
    closeEntry: (saved: boolean) => {
      setEntryOpen(false);
      if (saved) {
        savedOpener.current = entry?.returnFocus ?? "primary-record";
        setEntry(null);
      }
    },
    hasOtherDraft: () => [...dirty.current].some((key) => key !== "entry"),
    refresh,
    runServer,
    openEntry,
    announce: (value: string) => {
      if (
        scopeRef.current.profileId === scope.profileId &&
        scopeRef.current.generation === scope.generation
      )
        setAnnouncement(value);
    },
    updateSettings,
    setDirty: (key: string, value: boolean) => {
      if (
        scopeRef.current.profileId === scope.profileId &&
        scopeRef.current.generation === scope.generation
      )
        setDirty(key, value);
    },
  };
}
