import { Accordion, Anchor, Button } from "@mantine/core";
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
        {items.map(({ key, path, label, icon: Icon }) => (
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
            aria-label={
              key === "settings" && settingsControlId
                ? message("settingsTitle")
                : undefined
            }
            onClick={() => navigate(path)}
          >
            <span className={styles.destination}>
              <Icon
                className={
                  key === "settings" && settingsControlId
                    ? "settings-navigation-icon"
                    : undefined
                }
                size={19}
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>{label}</span>
            </span>
          </Button>
        ))}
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
  const groupLinks = groups.map((group) => (
    <div className="settings-navigation-group" key={group.key}>
      <span className="settings-navigation-group-label">
        {message(group.labelKey)}
      </span>
      <div className="settings-navigation-group-links">
        {group.areas.map((item) => (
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
      </div>
    </div>
  ));
  const homeButton = home && (
    <Button
      variant="subtle"
      size="md"
      mih={44}
      type="button"
      onClick={() => navigate(home.path)}
    >
      {message(home.titleKey)}
    </Button>
  );
  return (
    <>
      <nav
        className="settings-navigation settings-navigation-desktop"
        aria-label={message("settingsTitle")}
      >
        {homeButton}
        {groupLinks}
      </nav>
      <nav
        className="settings-navigation-mobile"
        aria-label={message("settingsTitle")}
      >
        {homeButton}
        <div id="settings-section-switcher" className={styles.switcher}>
          <Accordion key={active} variant="filled" transitionDuration={0}>
            <Accordion.Item value="sections">
              <Accordion.Control>
                {message("switchSettingsSection")}
              </Accordion.Control>
              <Accordion.Panel>
                <div className="settings-mobile-sections">{groupLinks}</div>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        </div>
      </nav>
    </>
  );
}
