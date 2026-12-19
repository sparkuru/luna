import { AccountBook } from "../features/account-book";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  useBlocker,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import type { ProfileSummary } from "../../shared/server-api";
import {
  AccountPanel,
  LedgerDirectoryPanel,
  ServerSyncPanel,
} from "../features/account";
import {
  serverLastOpenedMessage,
  serverMessage,
  serverStorageMessage,
  serverSyncStateMessage,
} from "../features/server-i18n";
import { defaultStatisticsAnchor, validateLedgerSearch } from "./search";
import { currentLocalMonth } from "../../shared/domain";
import { formatMonth } from "../i18n";
import { AppContext, errorMessage } from "../data/local";
import { ActionIcon, Anchor, Button, Group, Paper, Flex } from "@mantine/core";
import { Menu } from "lucide-react";
import { settingsNavigationItems } from "../features/settings-navigation";
import {
  PrimaryNavigation,
  SettingsNavigation,
  WebSidebar,
} from "./shell-navigation";
import { useShellSession } from "./use-shell-session";
import { BrandMark } from "../components/brand-mark";
import { LedgerRoute } from "../features/ledger";
import { Setup } from "../features/setup";
import { TransactionDialog } from "../features/entry";
import { BudgetEditor, Statistics } from "../features/budget";
import { Settings, LanguageSelect } from "../features/settings";
import { Categories } from "../features/categories";
import { LedgerTools } from "../features/tools";
import { getClientSurface } from "../client-surface";

const SETTINGS_PATHS = new Set(
  settingsNavigationItems(false).map(({ path }) => path),
);

export function App() {
  const isWebSurface = getClientSurface() === "web";
  const navigate = useNavigate();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const search = validateLedgerSearch(
    useRouterState({ select: (state) => state.location.search }),
  );
  const month = search.month ?? currentLocalMonth();
  const setMonth = (nextMonth: string) => {
    void navigate({
      to: path,
      search: {
        ...search,
        month: nextMonth,
        anchor: defaultStatisticsAnchor(nextMonth),
      },
    });
  };
  const {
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
    announce,
    visibility,
    toggle,
    entry,
    entryOpen,
    closeEntry,
    entryKey,
    hasOtherDraft,
    hasDirty,
    setDirty,
    refresh,
    updateSettings,
    runServer,
    openEntry,
  } = useShellSession(month);
  const settingsOrigin = useRef<{
    profileId: string;
    href: string;
    scroll: number;
  } | null>(null);
  useLayoutEffect(() => {
    const origin = settingsOrigin.current;
    if (!origin) return;
    if (
      origin.profileId !== scope.profileId ||
      (!SETTINGS_PATHS.has(path) && path !== "/budget")
    ) {
      settingsOrigin.current = null;
    } else if (path === "/settings") {
      const link = document.querySelector<HTMLAnchorElement>(
        `.settings-overview a[href="${origin.href}"]`,
      );
      if (!link) return;
      // TanStack Router resets scroll after the route's layout effects.
      requestAnimationFrame(() => {
        if (!link.isConnected) return;
        window.scrollTo(0, origin.scroll);
        link.focus({ preventScroll: true });
      });
      settingsOrigin.current = null;
    }
  }, [path, scope.profileId, snapshot]);
  const rootTarget =
    path === "/" && snapshot !== undefined && snapshot.workspace !== null
      ? "/luna"
      : null;
  useEffect(() => {
    if (rootTarget === null) return;
    void navigate({
      to: rootTarget,
      search,
      replace: true,
    });
  }, [
    navigate,
    rootTarget,
    search.anchor,
    search.month,
    search.period,
    search.type,
  ]);
  const [statisticsType, setStatisticsType] = useState<"income" | "expense">(
    "expense",
  );
  useEffect(() => {
    const root = document.documentElement;
    let fullHeight = window.innerHeight;
    let fullWidth = window.innerWidth;
    const update = () => {
      // Rotation changes the unobscured layout; IME resizing preserves its width.
      if (fullWidth !== window.innerWidth) {
        fullWidth = window.innerWidth;
        fullHeight = window.innerHeight;
      } else {
        fullHeight = Math.max(fullHeight, window.innerHeight);
      }
      const focused = document.activeElement;
      const textFocused =
        focused instanceof HTMLTextAreaElement ||
        (focused instanceof HTMLInputElement &&
          focused.inputMode !== "none" &&
          [
            "text",
            "search",
            "password",
            "email",
            "number",
            "url",
            "tel",
          ].includes(focused.type));
      const height = window.visualViewport?.height ?? window.innerHeight;
      root.dataset.mobileIme = String(
        root.dataset.clientSurface === "mobile" &&
          textFocused &&
          fullHeight - height > 140,
      );
    };
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      delete root.dataset.mobileIme;
    };
  }, []);

  useBlocker({
    shouldBlockFn: ({ next }) => {
      if (entryOpen) {
        window.dispatchEvent(new Event("luna:back"));
        return true;
      }
      const targetMonth = next.search.month ?? currentLocalMonth();
      const changingRoute = next.pathname !== path || targetMonth !== month;
      return (
        changingRoute && hasOtherDraft() && !window.confirm(m("discardDraft"))
      );
    },
    enableBeforeUnload: hasDirty,
  });
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = m("appTitle");
  }, [locale]);
  const settingsSubpage = path.startsWith("/settings/")
    ? (path.split("/")[2] ?? "")
    : "";
  const primarySection =
    path === "/luna"
      ? "ledger"
      : path === "/statistics"
        ? "statistics"
        : path === "/budget"
          ? "budget"
          : SETTINGS_PATHS.has(path)
            ? "settings"
            : path === "/" || path === "/setup"
              ? "setup"
              : "unknown";
  const goto = (to: string) => void navigate({ to, search });
  useEffect(() => {
    const back = (event: Event) => {
      if (event.defaultPrevented) return;
      // Native dispatch targets window itself; capture listeners on that same
      // target do not reliably precede the shell listener. Visible feature
      // dialogs own this event; closed persistent portals must not block routes.
      if (
        Array.from(
          document.querySelectorAll<HTMLElement>('[role="dialog"]'),
        ).some(
          (dialog) =>
            !dialog.closest(
              '[hidden], [inert], [aria-hidden="true"], [data-state="closed"]',
            ) &&
            getComputedStyle(dialog).visibility !== "hidden" &&
            dialog.getClientRects().length > 0,
        )
      )
        return;
      if (entryOpen) {
        event.preventDefault();
        window.dispatchEvent(new Event("luna:back"));
      } else if (path.startsWith("/settings/")) {
        event.preventDefault();
        void navigate({ to: "/settings", search });
      } else if (
        path === "/settings" ||
        path === "/statistics" ||
        path === "/budget"
      ) {
        event.preventDefault();
        void navigate({ to: "/luna", search });
      }
    };
    window.addEventListener("luna:navigate-back", back);
    return () => window.removeEventListener("luna:navigate-back", back);
  }, [
    entryOpen,
    navigate,
    path,
    search.anchor,
    search.month,
    search.period,
    search.type,
  ]);
  if (server && hostStatus.error && !serverStatus)
    return (
      <main id="main-content" className="app-shell">
        <p id="global-error" className="global-alert" role="alert">
          {errorMessage(locale, hostStatus.error)}
        </p>
        <Button id="retry-load" onClick={() => void hostStatus.refetch()}>
          {m("tryAgain")}
        </Button>
      </main>
    );
  if (switching || (!!server && hostStatus.isPending))
    return (
      <div className="app-shell" role="status">
        {m("loading")}
      </div>
    );
  if (
    (settingsQuery.isPending || snapshotQuery.isPending) &&
    (!settings || !snapshot)
  )
    return (
      <div className="app-shell">
        <div className="loading-state animate-pulse" role="status">
          {m("loading")}
        </div>
      </div>
    );
  if (!settings || !snapshotForContext) {
    return (
      <div className="app-shell">
        <header className="topbar">
          <span className="brand">Luna</span>
        </header>
        <main id="main-content" tabIndex={-1}>
          <p className="global-alert" id="global-error" role="alert">
            {errorMessage(locale, settingsQuery.error ?? snapshotQuery.error)}
          </p>
          <Button
            id="retry-load"
            onClick={() => {
              void settingsQuery.refetch();
              void snapshotQuery.refetch();
            }}
          >
            {m("tryAgain")}
          </Button>
        </main>
      </div>
    );
  }
  if (primarySection === "unknown") return null;
  if (server && showStartupPicker === true && profilesQuery.data) {
    return (
      <StartupLedgerPicker
        profiles={profilesQuery.data}
        activeId={scope.profileId}
        busy={serverBusy || switching}
        locale={locale}
        onChoose={async (id) => {
          if (id === scope.profileId) {
            setShowStartupPicker(false);
            return;
          }
          if (await runServer(() => server.selectProfile(id), true))
            setShowStartupPicker(false);
        }}
        onCreate={async (importBackup) => {
          if (await runServer(() => server.createLocalProfile(), true)) {
            setShowStartupPicker(false);
            if (importBackup) goto("/settings/backup");
          }
        }}
      />
    );
  }
  const workspace = snapshotForContext.workspace;
  const snapshotReady = snapshot !== undefined;
  return (
    <AppContext.Provider
      key={scope.profileId}
      value={{
        scope,
        serverStatus,
        serverBusy,
        serverError,
        runServer,
        snapshot: snapshotForContext,
        settings,
        month,
        locale,
        message: m,
        errorMessage: (error) => errorMessage(locale, error),
        refresh,
        announce,
        updateSettings,
        setDirty,
      }}
    >
      <Anchor
        underline="never"
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        {m("skipLink")}
      </Anchor>
      <div className={`app-shell${isWebSurface ? " client-surface-web" : ""}`}>
        {workspace && isWebSurface ? (
          <WebSidebar
            active={
              isWebSurface && primarySection === "budget"
                ? "settings"
                : primarySection
            }
            locale={locale}
            message={m}
            navigate={goto}
            announcement={announcement}
            demo={
              import.meta.env.VITE_LUNA_TRIAL === "true" &&
              workspace.id.startsWith("trial-")
            }
            web
          />
        ) : (
          <>
            <header
              className={`topbar${isWebSurface ? " web-setup-topbar" : ""}`}
            >
              <Anchor
                underline="never"
                className="brand"
                href="/luna"
                aria-label={m("homeLabel")}
                onClick={(e) => {
                  e.preventDefault();
                  goto("/luna");
                }}
              >
                <BrandMark />
                <span>{m("appTitle")}</span>
              </Anchor>
              {workspace && (
                <span className="topbar-workspace">{workspace.name}</span>
              )}
              <div className="status-row">
                {getClientSurface() !== "mobile" &&
                  (!isWebSurface || workspace) && (
                    <ActionIcon
                      id="open-secondary-menu"
                      className="menu-button"
                      variant="outline"
                      aria-label={m("openSettingsSection")}
                      onClick={() => goto("/settings")}
                    >
                      <Menu className="menu-icon" aria-hidden="true" />
                    </ActionIcon>
                  )}
                {!workspace && <LanguageSelect id="setup-language" />}
                <span
                  className="visually-hidden"
                  id="live-status"
                  aria-live="polite"
                >
                  {announcement}
                </span>
              </div>
            </header>
            {workspace && (
              <PrimaryNavigation
                active={primarySection}
                locale={locale}
                navigate={goto}
                {...(getClientSurface() === "mobile"
                  ? { settingsControlId: "open-secondary-menu" }
                  : {})}
                record={() =>
                  openEntry({ type: "expense", returnFocus: "primary-record" })
                }
                message={m}
              />
            )}
          </>
        )}
        <main id="main-content" tabIndex={-1}>
          {isWebSurface && workspace && path === "/luna" && announcement && (
            <div className="web-action-toast" aria-hidden="true">
              {announcement}
            </div>
          )}
          {workspace &&
            (primarySection === "settings" ||
              (isWebSurface && primarySection === "budget")) &&
            (getClientSurface() === "mobile"
              ? path !== "/settings"
              : !isWebSurface || path !== "/settings") && (
              <SettingsNavigation
                active={
                  path === "/settings/sync/advanced"
                    ? "advanced"
                    : path === "/budget"
                      ? "budget"
                      : settingsSubpage || "settings"
                }
                navigate={goto}
                message={m}
                web={isWebSurface}
              />
            )}
          {workspace && primarySection === "ledger" ? (
            <LedgerRoute
              entryOpen={entryOpen}
              key={scope.profileId}
              loading={!snapshotReady || !snapshotForContext.summary}
              month={month}
              locale={locale}
              message={m}
              changeMonth={setMonth}
              onRetry={() => void snapshotQuery.refetch()}
              error={
                snapshotQuery.error
                  ? errorMessage(locale, snapshotQuery.error)
                  : ""
              }
              openEntry={openEntry}
              type={search.type ?? "all"}
              changeType={(type) => {
                void navigate({
                  to: path,
                  search: { ...search, type },
                  resetScroll: false,
                }).then(() => {
                  requestAnimationFrame(() =>
                    document
                      .getElementById("filter-type")
                      ?.focus({ preventScroll: true }),
                  );
                });
              }}
              visibility={visibility}
              toggle={toggle}
              web={isWebSurface}
            />
          ) : workspace && !snapshotReady ? (
            <>
              <section className="panel month-loading-state" role="status">
                <p className="kicker">{formatMonth(locale, month)}</p>
                <p>{m("loadingMonth")}</p>
                {snapshotQuery.error && (
                  <p className="form-alert" role="alert">
                    {errorMessage(locale, snapshotQuery.error)}{" "}
                    <Button
                      variant="outline"
                      onClick={() => void snapshotQuery.refetch()}
                    >
                      {m("tryAgain")}
                    </Button>
                  </p>
                )}
              </section>
            </>
          ) : workspace && snapshotForContext.summary ? (
            primarySection === "statistics" ? (
              <Statistics
                navigate={goto}
                period={search.period ?? "month"}
                anchor={search.anchor ?? defaultStatisticsAnchor(month)}
                type={statisticsType}
                web={isWebSurface}
                onPeriodChange={(period) =>
                  void navigate({ to: path, search: { ...search, period } })
                }
                onAnchorChange={(anchor) =>
                  void navigate({
                    to: path,
                    search: { ...search, month: anchor.slice(0, 7), anchor },
                  })
                }
                onMonthChange={setMonth}
                onTypeChange={setStatisticsType}
              />
            ) : primarySection === "budget" ? (
              <BudgetEditor
                navigate={goto}
                key={`${workspace.id}:${month}`}
                web={isWebSurface}
                changeMonth={setMonth}
              />
            ) : primarySection === "settings" ? (
              settingsSubpage === "funds" ? (
                <AccountBook key={workspace.id} />
              ) : settingsSubpage === "ledgers" ? (
                <LedgerDirectoryPanel />
              ) : settingsSubpage === "categories" ? (
                <Categories />
              ) : settingsSubpage === "budget" ? (
                <BudgetEditor
                  navigate={goto}
                  key={`${workspace.id}:${month}`}
                  web={isWebSurface}
                  changeMonth={setMonth}
                />
              ) : settingsSubpage === "account" ? (
                <AccountPanel navigate={goto} />
              ) : settingsSubpage === "sync" ? (
                path === "/settings/sync/advanced" ? (
                  <Settings section="advanced" />
                ) : server ? (
                  <ServerSyncPanel navigate={goto} />
                ) : (
                  <LedgerTools page="sync" active navigate={goto} />
                )
              ) : settingsSubpage === "backup" ? (
                <LedgerTools page="backup" active />
              ) : settingsSubpage === "conflicts" ? (
                <LedgerTools page="conflicts" active />
              ) : settingsSubpage === "preferences" ? (
                <Settings section="preferences" />
              ) : (
                <Settings
                  section="overview"
                  navigate={(href) => {
                    if (isWebSurface)
                      settingsOrigin.current = {
                        profileId: scope.profileId,
                        href,
                        scroll: window.scrollY,
                      };
                    goto(href);
                  }}
                  web={isWebSurface}
                />
              )
            ) : null
          ) : (
            <>
              {path === "/settings/backup" || path === "/settings/account" ? (
                <>
                  <Button
                    id="setup-back"
                    variant="outline"
                    onClick={() => goto("/")}
                  >
                    {m("setupBack")}
                  </Button>
                  {path === "/settings/backup" ? (
                    <LedgerTools page="backup" active />
                  ) : (
                    <AccountPanel navigate={goto} />
                  )}
                </>
              ) : (
                <Setup navigate={goto} />
              )}
            </>
          )}
          {snapshotQuery.error && snapshotReady && (
            <p className="global-alert" role="alert">
              {errorMessage(locale, snapshotQuery.error)}{" "}
              <Button
                variant="outline"
                onClick={() => void snapshotQuery.refetch()}
              >
                {m("tryAgain")}
              </Button>
            </p>
          )}
        </main>
      </div>
      {entry && workspace && (
        <TransactionDialog
          key={entryKey}
          entry={entry}
          open={entryOpen}
          close={() => closeEntry(false)}
          saved={() => closeEntry(true)}
        />
      )}
    </AppContext.Provider>
  );
}

function StartupLedgerPicker({
  profiles,
  activeId,
  busy,
  locale,
  onChoose,
  onCreate,
}: {
  profiles: ProfileSummary[];
  activeId: string;
  busy: boolean;
  locale: import("../../shared/settings").AppLocale;
  onChoose: (id: string) => Promise<void>;
  onCreate: (importBackup: boolean) => Promise<void>;
}) {
  const m = (key: Parameters<typeof serverMessage>[1]) =>
    serverMessage(locale, key);
  return (
    <main id="local-ledger-start" className="app-shell" tabIndex={-1}>
      <Flex
        direction="column"
        component="section"
        className="panel"
        mx="auto"
        maw="42rem"
        gap="lg"
      >
        <p className="eyebrow">{m("local")}</p>
        <h1>{m("profiles")}</h1>
        <p>{m("localNotice")}</p>
        <Flex
          direction="column"
          component="ul"
          gap="sm"
          aria-label={m("profiles")}
        >
          {profiles.map((profile) => (
            <Paper component="li" key={profile.id} withBorder p="md">
              <Group justify="space-between">
                <div>
                  <strong>{profile.displayName}</strong>
                  <p className="helper">
                    {profile.binding
                      ? m("serverCopy")
                      : m(
                          profile.id === "legacy-local"
                            ? "originalLocal"
                            : "local",
                        )}
                  </p>
                  <p className="helper">
                    {m("storageLabel")}:{" "}
                    {serverStorageMessage(locale, profile.storageKind)}
                  </p>
                  <p className="helper">
                    {m("lastOpened")}:{" "}
                    {serverLastOpenedMessage(locale, profile.lastOpenedAt)}
                  </p>
                  <p className="helper">
                    {m("syncStateLabel")}:{" "}
                    {serverSyncStateMessage(locale, profile.syncState)}
                  </p>
                  {!profile.available && (
                    <p className="helper" role="status">
                      {m("unavailableProfile")}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant={profile.id === activeId ? "light" : "filled"}
                  disabled={busy || !profile.available}
                  aria-current={profile.id === activeId ? "true" : undefined}
                  onClick={() => void onChoose(profile.id)}
                >
                  {profile.id === activeId ? m("active") : m("chooseProfile")}
                </Button>
              </Group>
            </Paper>
          ))}
        </Flex>
        <Group gap="sm">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void onCreate(false)}
          >
            {m("createLocalLedger")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void onCreate(true)}
          >
            {m("importBackupIntoNewLedger")}
          </Button>
        </Group>
      </Flex>
    </main>
  );
}
