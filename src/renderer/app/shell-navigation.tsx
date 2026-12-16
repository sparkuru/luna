import { useRef, useState } from "react";
import { useMediaQuery, useTimeout } from "@mantine/hooks";
import { Badge, Anchor, Button, Tooltip } from "@mantine/core";
import { useApp } from "../data/local";
import { serverSyncStateMessage } from "../features/server-i18n";
import { settingsCopy } from "../features/settings-copy";
import { BrandMark } from "../components/brand-mark";
import { getClientSurface } from "../client-surface";
import type { MessageKey } from "../i18n";
import styles from "./shell.module.css";
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Plus,
  Settings as SettingsIcon,
  Wallet,
} from "lucide-react";
import {
  settingsAreaGroups,
  settingsNavigationItems,
} from "../features/settings-navigation";

export function WebSidebar({
  active,
  locale,
  message,
  navigate,
  announcement,
  demo,
  web,
}: {
  active: string;
  locale: import("../../shared/settings").AppLocale;
  message: (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ) => string;
  navigate: (to: string) => void;
  announcement: string;
  demo: boolean;
  web: boolean;
}) {
  return (
    <aside className="web-sidebar" aria-label={message("primaryNavigation")}>
      <div className="web-sidebar-header">
        <Anchor
          underline="never"
          className="brand"
          href="/luna"
          aria-label={message("homeLabel")}
          onClick={(event) => {
            event.preventDefault();
            navigate("/luna");
          }}
        >
          <BrandMark />
          <span>{message("appTitle")}</span>
        </Anchor>
        {demo && (
          <Badge variant="light" tt="none">
            {settingsCopy(locale).demo}
          </Badge>
        )}
      </div>
      <PrimaryNavigation
        active={active}
        locale={locale}
        navigate={navigate}
        settingsControlId="open-secondary-menu"
        web={web}
        message={message}
      />
      <span className="visually-hidden" id="live-status" aria-live="polite">
        {announcement}
      </span>
    </aside>
  );
}

export function PrimaryNavigation({
  active,
  locale,
  navigate,
  record,
  settingsControlId,
  web = false,
  message,
}: {
  active: string;
  locale: import("../../shared/settings").AppLocale;
  navigate: (to: string) => void;
  record?: () => void;
  settingsControlId?: string;
  web?: boolean;
  message: (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ) => string;
}) {
  const mobile = getClientSurface() === "mobile";
  const compact = useMediaQuery("(max-width: 767px)") && web;
  const [hint, setHint] = useState<string | null>(null);
  const pressed = useRef<string | null>(null);
  const held = useRef<string | null>(null);
  const reveal = useTimeout(() => {
    held.current = pressed.current;
    setHint(pressed.current);
  }, 500);
  const hide = useTimeout(() => setHint(null), 1200);
  function dismiss() {
    reveal.clear();
    hide.clear();
    pressed.current = null;
    setHint(null);
  }
  const items = [
    {
      key: "ledger",
      path: "/luna",
      label: message(mobile ? "ledgerNav" : "recentLedger"),
      icon: BookOpen,
    },
    {
      key: "statistics",
      path: "/statistics",
      label: message(mobile ? "statisticsNav" : "categoryBreakdown"),
      icon: BarChart3,
    },
    ...(!web
      ? [
          {
            key: "budget",
            path: "/budget",
            label: message(mobile ? "budgetNav" : "monthlyLimit"),
            icon: Wallet,
          },
        ]
      : []),
    {
      key: "settings",
      path: "/settings",
      label: message("settingsTitle"),
      icon: SettingsIcon,
    },
  ];
  return (
    <nav
      className="primary-navigation"
      aria-label={message("primaryNavigation")}
    >
      <div className="primary-navigation-links">
        {items.map(({ key, path, label, icon: Icon }) => {
          const button = (
            <Button
              key={key}
              variant={active === key ? "light" : "subtle"}
              color={active === key ? "indigo" : "gray"}
              px={web ? 8 : 0}
              h="auto"
              id={key === "settings" ? settingsControlId : undefined}
              type="button"
              className={`primary-navigation-link${active === key ? " is-active" : ""}`}
              aria-current={active === key ? "page" : undefined}
              aria-label={label}
              onPointerDown={(event) => {
                held.current = null;
                if (!compact || !event.isPrimary || event.button !== 0) return;
                dismiss();
                pressed.current = key;
                reveal.start();
              }}
              onPointerUp={() => {
                reveal.clear();
                pressed.current = null;
                if (held.current === key) hide.start();
              }}
              onPointerLeave={() => {
                if (pressed.current === key) dismiss();
              }}
              onPointerCancel={dismiss}
              onContextMenu={(event) => {
                if (compact && pressed.current === key) event.preventDefault();
              }}
              onFocus={(event) => {
                if (compact && event.currentTarget.matches(":focus-visible")) {
                  hide.clear();
                  setHint(key);
                }
              }}
              onBlur={() => {
                if (hint === key) setHint(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") dismiss();
              }}
              onClick={(event) => {
                // A touch release may dispatch a compatibility click after pointerup.
                if (held.current === key && event.detail !== 0) {
                  held.current = null;
                  return;
                }
                dismiss();
                navigate(path);
              }}
            >
              <span className={styles.destination}>
                <Icon
                  className={
                    key === "settings" && settingsControlId
                      ? "settings-navigation-icon"
                      : undefined
                  }
                  size={compact ? 23 : 19}
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                {!compact && <span>{label}</span>}
              </span>
            </Button>
          );
          return compact ? (
            <Tooltip
              key={key}
              label={label}
              opened={hint === key}
              events={{ hover: false, focus: false, touch: false }}
              withArrow
            >
              {button}
            </Tooltip>
          ) : button;
        })}
      </div>
      {record && (
        <Button
          id="primary-record"
          px={4}
          h="auto"
          type="button"
          className="primary-record-button"
          onClick={record}
        >
          <span className={styles.destination}>
            <Plus size={24} strokeWidth={2.3} aria-hidden="true" />
            <span>{message(mobile ? "mobileRecord" : "addTransaction")}</span>
          </span>
        </Button>
      )}
    </nav>
  );
}

export function SettingsNavigation({
  active,
  navigate,
  message,
  web,
}: {
  active: string;
  navigate: (to: string) => void;
  message: (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ) => string;
  web: boolean;
}) {
  const app = useApp();
  const items = settingsNavigationItems(web);
  if (getClientSurface() === "mobile")
    return (
      <nav
        className="mobile-settings-back"
        aria-label={message("settingsTitle")}
      >
        <Button
          id="settings-back"
          type="button"
          variant="subtle"
          onClick={() => navigate("/settings")}
        >
          <ArrowLeft aria-hidden="true" />
          {message("settingsTitle")}
        </Button>
      </nav>
    );
  if (!web)
    return (
      <nav
        className="settings-navigation"
        aria-label={message("settingsTitle")}
      >
        {items.map((item) => (
          <Button
            key={item.key}
            variant={active === item.key ? "light" : "subtle"}
            size="md"
            px={8}
            mih={44}
            h="auto"
            type="button"
            className={active === item.key ? "is-active" : ""}
            aria-current={active === item.key ? "page" : undefined}
            onClick={() => navigate(item.path)}
          >
            {message(item.titleKey)}
          </Button>
        ))}
      </nav>
    );
  const home = items[0];
  const groups = settingsAreaGroups(true);
  const copy = settingsCopy(app.locale);
  const syncState = app.serverStatus?.profile.syncState;
  const context: Partial<
    Record<(typeof items)[number]["key"], string | undefined>
  > = {
    ledgers: app.snapshot.workspace?.name,
    sync:
      syncState === "failed" || syncState === "pending"
        ? serverSyncStateMessage(app.locale, syncState)
        : undefined,
    conflicts: app.snapshot.conflictCount
      ? copy.pending(app.snapshot.conflictCount)
      : undefined,
  };
  const groupLinks = groups.map((group) => (
    <div className="settings-navigation-group" key={group.key}>
      <span className={styles.groupTitle}>
        {group.key === "workspace" ? copy.workspace : message(group.labelKey)}
      </span>
      <div className="settings-navigation-group-links">
        {group.areas.map((item) => (
          <Button
            key={item.key}
            variant={active === item.key ? "light" : "subtle"}
            c={active === item.key ? "indigo.8" : "gray.8"}
            size="md"
            justify="start"
            fullWidth
            px={8}
            mih={44}
            h="auto"
            type="button"
            className={active === item.key ? "is-active" : ""}
            aria-current={active === item.key ? "page" : undefined}
            onClick={() => navigate(item.path)}
          >
            <span className={styles.directoryText}>
              {copy.areas[item.key] ?? message(item.titleKey)}
              {context[item.key] && <small>{context[item.key]}</small>}
            </span>
          </Button>
        ))}
      </div>
    </div>
  ));
  const homeButton = home && (
    <Button
      variant="subtle"
      size="md"
      mih={44}
      type="button"
      leftSection={<ArrowLeft size={18} aria-hidden="true" />}
      onClick={() => navigate(home.path)}
    >
      {message(home.titleKey)}
    </Button>
  );
  return (
    <>
      <nav
        className={`settings-navigation-desktop ${styles.directory}`}
        aria-label={message("settingsTitle")}
      >
        {home && (
          <Button
            variant="subtle"
            c="gray.9"
            px={8}
            size="md"
            mih={44}
            type="button"
            onClick={() => navigate(home.path)}
          >
            {copy.overview}
          </Button>
        )}
        {groupLinks}
      </nav>
      <nav
        className={`settings-navigation-mobile ${styles.back}`}
        aria-label={message("settingsTitle")}
      >
        {homeButton}
      </nav>
    </>
  );
}
