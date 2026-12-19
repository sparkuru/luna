import { settingsCopy } from "./settings-copy";
import { serverMessage, serverSyncStateMessage } from "./server-i18n";
import { useEffect, useRef, useState } from "react";
import type {
  AppLocale,
  ConfigureConfigSyncInput,
} from "../../shared/settings";
import { useApp, formString, formChecked } from "../data/local";
import { syncStatusMessageKey, type MessageKey } from "../i18n";
import {
  Alert,
  Button,
  Checkbox,
  Group,
  NativeSelect,
  Stack,
  Fieldset,
  NavLink,
} from "@mantine/core";
import styles from "./management.module.css";
import { Field } from "../components/form";
import {
  ArrowRight,
  ChevronRight,
  BookOpen,
  Tags,
  SlidersHorizontal,
  CircleUserRound,
  RefreshCw,
  CloudCog,
  Archive,
  GitMerge,
  Wallet,
} from "lucide-react";
import { getClientSurface } from "../client-surface";
import {
  settingsAreaDefinitions,
  settingsAreaGroups,
  mobileSettingsAreaGroups,
  type SettingsAreaDefinition,
} from "./settings-navigation";
export function LanguageSelect({ id }: { id: string }) {
  const app = useApp();
  return (
    <NativeSelect
      size="lg"
      label={app.message("language")}
      id={id}
      value={app.locale}
      onChange={(e) => {
        void window.lunaLedger
          .updateSettings({ locale: e.target.value as AppLocale })
          .then(app.updateSettings)
          .catch((error) => app.announce(app.errorMessage(error)));
      }}
    >
      <option value="zh-CN">{app.message("languageZh")}</option>
      <option value="en">{app.message("languageEn")}</option>
    </NativeSelect>
  );
}
export type SettingsSection =
  "legacy" | "overview" | "preferences" | "advanced";

export function Settings({
  section = "legacy",
  navigate,
  web = false,
}: {
  section?: SettingsSection;
  navigate?: (path: string) => void;
  web?: boolean;
} = {}) {
  const app = useApp();
  const { settings, message: m } = app;
  const mobile = getClientSurface() === "mobile";
  const Title = getClientSurface() === "web" ? "h1" : "h2";
  const [error, setError] = useState("");
  const [privacy, setPrivacy] = useState(
    settings.hideSensitiveAmountsByDefault,
  );
  const [policy, setPolicy] = useState(settings.syncAllPortableSettings);
  useEffect(
    () => setPrivacy(settings.hideSensitiveAmountsByDefault),
    [settings.hideSensitiveAmountsByDefault],
  );
  useEffect(
    () => setPolicy(settings.syncAllPortableSettings),
    [settings.syncAllPortableSettings],
  );
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const unavailable = !settings.configSyncAvailable;
  const actionsDisabled =
    unavailable || !settings.syncAllPortableSettings || busy;
  useEffect(() => () => app.setDirty("config", false), []);
  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(app.errorMessage(e));
      try {
        app.updateSettings(await window.lunaLedger.getSettings());
      } catch {
        /* Retain the last safe settings projection. */
      }
    } finally {
      setBusy(false);
    }
  }
  const clearSecrets = () => {
    formRef.current
      ?.querySelectorAll<HTMLInputElement>('input[type="password"]')
      .forEach((input) => {
        input.value = "";
      });
    app.setDirty("config", false);
  };
  async function configure(form: HTMLFormElement) {
    if (
      app.serverStatus?.preferences.enabled &&
      !window.confirm(serverMessage(app.locale, "confirmPreferencesS3"))
    )
      return;
    const token = formString(form, "sessionToken");
    const value: ConfigureConfigSyncInput = {
      connection: {
        endpoint: formString(form, "endpoint"),
        region: formString(form, "region"),
        bucket: formString(form, "bucket"),
        prefix: formString(form, "prefix"),
        forcePathStyle: formChecked(form, "forcePathStyle"),
      },
      credentials: {
        accessKeyId: formString(form, "accessKeyId"),
        secretAccessKey: formString(form, "secretAccessKey"),
        passphrase: formString(form, "passphrase"),
        ...(token ? { sessionToken: token } : {}),
      },
      rememberSecrets: formChecked(form, "rememberSecrets"),
    };
    await action(async () => {
      app.updateSettings(await window.lunaLedger.configureConfigSync(value));
      clearSecrets();
      await app.refresh();
      app.announce(m("connectionSaved"));
    });
  }
  const fields: {
    id: string;
    name: string;
    label: MessageKey;
    type?: string;
    required?: boolean;
  }[] = [
    {
      id: "endpoint",
      name: "endpoint",
      label: "endpoint",
      type: "url",
      required: true,
    },
    { id: "region", name: "region", label: "region", required: true },
    { id: "bucket", name: "bucket", label: "bucket", required: true },
    { id: "prefix", name: "prefix", label: "prefix" },
    {
      id: "access-key",
      name: "accessKeyId",
      label: "accessKeyId",
      type: "password",
      required: true,
    },
    {
      id: "secret-key",
      name: "secretAccessKey",
      label: "secretAccessKey",
      type: "password",
      required: true,
    },
    {
      id: "session-token",
      name: "sessionToken",
      label: "sessionToken",
      type: "password",
    },
    {
      id: "passphrase",
      name: "passphrase",
      label: "syncPassphrase",
      type: "password",
      required: true,
    },
  ];
  const showPreferences = section === "legacy" || section === "preferences";
  const showAdvanced = section === "legacy" || section === "advanced";
  if (section === "overview")
    return <SettingsOverview navigate={navigate} web={web} />;
  return (
    <section className={styles.page} aria-labelledby="settings-title">
      <div>
        <div>
          <Title id="settings-title">
            {m(
              section === "preferences"
                ? "preferencesTitle"
                : section === "advanced"
                  ? "advancedSettingsTitle"
                  : "settingsTitle",
            )}
          </Title>
          {!mobile && (
            <p>
              {m(
                section === "preferences"
                  ? "preferencesHelp"
                  : section === "advanced"
                    ? "advancedSettingsHelp"
                    : unavailable
                      ? "settingsDescriptionWeb"
                      : "settingsDescription",
              )}
            </p>
          )}
        </div>
      </div>
      {error && (
        <Alert id="settings-alert" color="red">
          {error}
        </Alert>
      )}
      <Stack>
        {showPreferences && (
          <>
            <LanguageSelect id="settings-language" />
            <Fieldset legend={m("privacyTitle")}>
              <Checkbox
                mih={44}
                size="md"
                label={m("hideByDefault")}
                id="hide-default"

                checked={privacy}
                onChange={(e) => {
                  const value = e.target.checked;
                  setPrivacy(value);
                  void action(async () => {
                    try {
                      app.updateSettings(
                        await window.lunaLedger.updateSettings({
                          hideSensitiveAmountsByDefault: value,
                        }),
                      );
                    } catch (e) {
                      setPrivacy(settings.hideSensitiveAmountsByDefault);
                      throw e;
                    }
                  });
                }}
              />
              <p>{m("hideByDefaultHelp")}</p>
              {!mobile && <p>{m("revealAmountsHelp")}</p>}
            </Fieldset>
          </>
        )}
        {showAdvanced && (
          <Fieldset legend={m("configSyncTitle")}>
            <Checkbox
              mih={44}
              size="md"
              label={m("syncMaster")}
              id="sync-all"

              checked={!unavailable && policy}
              disabled={unavailable || busy}
              onChange={(e) => {
                const value = e.target.checked;
                setPolicy(value);
                void action(async () => {
                  try {
                    app.updateSettings(
                      await window.lunaLedger.updateSettings({
                        syncAllPortableSettings: value,
                      }),
                    );
                  } catch (e) {
                    setPolicy(settings.syncAllPortableSettings);
                    throw e;
                  }
                });
              }}
            />
            <p id="sync-policy-help">
              {m(
                settings.syncAllPortableSettings
                  ? "syncMasterHelpOn"
                  : "syncMasterHelpOff",
              )}
            </p>
            <p>
              <strong>{m("statusLabel")}:</strong>{" "}
              <span id="sync-status-text">
                {m(syncStatusMessageKey(settings.lastSync.code))}
              </span>
            </p>
          </Fieldset>
        )}
      </Stack>
      {showAdvanced && (
        <div id="config-sync-details">
          <Button
            variant="light"
            aria-expanded={expanded}
            aria-controls="config-sync-form"
            onClick={() => setExpanded(!expanded)}
          >
            {m("connectionTitle")}
          </Button>
          <form
            ref={formRef}
            id="config-sync-form"
            hidden={!expanded}
            aria-disabled={unavailable}
            noValidate
            onChange={() => app.setDirty("config", true)}
            onSubmit={(e) => {
              e.preventDefault();
              if (!unavailable) void configure(e.currentTarget);
            }}
          >
            <Fieldset
              disabled={unavailable || busy}
              legend={m("connectionTitle")}
            >
              <p id="sync-platform-note">
                {m(unavailable ? "desktopOnlySync" : "connectionHelp")}
              </p>
              <div className={styles.grid}>
                {fields.map((field) => (
                  <Field
                    key={field.id}
                    id={`sync-${field.id}`}
                    name={field.name}
                    label={m(field.label)}
                    type={field.type ?? "text"}
                    autoComplete="off"
                    required={field.required ?? false}
                    defaultValue={
                      field.type === "password"
                        ? ""
                        : String(
                            settings.syncConnection?.[
                              field.name as
                                "endpoint" | "region" | "bucket" | "prefix"
                            ] ?? "",
                          )
                    }
                    maxLength={field.name === "passphrase" ? 1024 : undefined}
                  />
                ))}
                <Checkbox
                  mih={44}
                  size="md"
                  label={m("forcePathStyle")}
                  id="sync-path-style"
                  name="forcePathStyle"

                  defaultChecked={
                    settings.syncConnection?.forcePathStyle ?? false
                  }
                />
                <p>{m("syncPassphraseHelp")}</p>
                <Checkbox
                  mih={44}
                  size="md"
                  label={m("rememberSecrets")}
                  id="remember-secrets"
                  name="rememberSecrets"

                  disabled={settings.secretPersistence !== "secure"}
                />
                <p>{m("rememberSecretsHelp")}</p>
              </div>
              <p id="secret-persistence-help">
                {m(
                  settings.secretPersistence === "secure"
                    ? "secretStatusSecure"
                    : settings.secretPersistence === "session-only"
                      ? "secretStatusSession"
                      : "secretStatusUnavailable",
                )}
              </p>
              <p id="secret-availability-help">
                {m(
                  settings.hasConfigSyncSecrets
                    ? "configuredSecrets"
                    : "missingSecrets",
                )}
              </p>
              <Group gap="xs">
                <Button id="save-sync-connection" type="submit">
                  {m("saveConnection")}
                </Button>
                <Button
                  id="test-sync-connection"
                  type="button"
                  variant="outline"
                  disabled={actionsDisabled}
                  onClick={() =>
                    void action(async () => {
                      const result = await window.lunaLedger.testConfigSync();
                      app.updateSettings(result.settings);
                      app.announce(m(syncStatusMessageKey(result.code)));
                    })
                  }
                >
                  {m("testConnection")}
                </Button>
                <Button
                  id="sync-now"
                  type="button"
                  variant="outline"
                  disabled={actionsDisabled}
                  onClick={() =>
                    void action(async () => {
                      const result = await window.lunaLedger.syncConfigNow();
                      app.updateSettings(result.settings);
                      app.announce(m(syncStatusMessageKey(result.code)));
                    })
                  }
                >
                  {m("syncNow")}
                </Button>
                <Button
                  id="clear-sync-connection"
                  type="button"
                  variant="subtle"
                  color="red"
                  onClick={() => {
                    if (window.confirm(m("clearConnectionConfirm")))
                      void action(async () => {
                        app.updateSettings(
                          await window.lunaLedger.clearConfigSync(),
                        );
                        formRef.current?.reset();
                        clearSecrets();
                        app.announce(m("connectionCleared"));
                      });
                  }}
                >
                  {m("clearConnection")}
                </Button>
              </Group>
              <p id="sync-action-help">
                {unavailable
                  ? m("desktopOnlySyncHelp")
                  : actionsDisabled
                    ? m("syncDisabledActionHelp")
                    : ""}
              </p>
            </Fieldset>
          </form>
        </div>
      )}
    </section>
  );
}

const areaIcons = {
  funds: Wallet,
  ledgers: BookOpen,
  categories: Tags,
  preferences: SlidersHorizontal,
  account: CircleUserRound,
  sync: RefreshCw,
  advanced: CloudCog,
  backup: Archive,
  conflicts: GitMerge,
  budget: Wallet,
};

export function SettingsOverview({
  navigate,
  web = false,
}: {
  navigate: ((path: string) => void) | undefined;
  web: boolean;
}) {
  const app = useApp();
  const m = app.message;
  const mobile = getClientSurface() === "mobile";
  const copy = settingsCopy(app.locale);
  const sections = settingsAreaDefinitions(web);
  const groups = mobile ? mobileSettingsAreaGroups() : settingsAreaGroups(web);
  const status: Partial<
    Record<SettingsAreaDefinition["key"], string | undefined>
  > = {
    ledgers: app.snapshot.workspace?.name,
    preferences: m(app.locale === "zh-CN" ? "languageZh" : "languageEn"),
    account: app.serverStatus
      ? (app.serverStatus.account?.username ?? copy.signedOut)
      : undefined,
    sync: app.serverStatus
      ? serverSyncStateMessage(app.locale, app.serverStatus.profile.syncState)
      : undefined,
    conflicts:
      app.snapshot.conflictCount === undefined
        ? undefined
        : copy.pending(app.snapshot.conflictCount),
  };
  const renderCard = (item: SettingsAreaDefinition) => {
    const Icon = areaIcons[item.key];
    return (
      <NavLink
        mih={48}
        className="settings-overview-card"
        classNames={
          web
            ? { root: styles.entry!, body: styles.body!, label: styles.label! }
            : {}
        }
        leftSection={
          web && <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
        }
        data-settings-area={item.key}
        href={item.path}
        key={item.path}
        onClick={(event) => {
          if (
            !navigate ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          navigate(item.path);
        }}
        label={
          web ? (
            <>
              <span>{copy.areas[item.key] ?? m(item.titleKey)}</span>
              {status[item.key] && (
                <span
                  className={styles.status}
                  data-attention={
                    (item.key === "conflicts" &&
                      !!app.snapshot.conflictCount) ||
                    (item.key === "sync" &&
                      app.serverStatus?.profile.syncState === "failed")
                  }
                >
                  {status[item.key]}
                </span>
              )}
            </>
          ) : (
            <strong>
              {m(
                mobile && item.key === "sync"
                  ? "mobileLedgerSync"
                  : item.titleKey,
              )}
            </strong>
          )
        }
        description={
          !web &&
          (!mobile || item.key === "ledgers" || item.key === "conflicts") &&
          (item.key === "conflicts"
            ? app.snapshot.conflictCount
              ? m("ledgerConflictNotice", { count: app.snapshot.conflictCount })
              : m("conflictsClear")
            : mobile
              ? app.snapshot.workspace?.name
              : m(item.helpKey))
        }
        rightSection={
          mobile || web ? (
            <ChevronRight size={web ? 18 : 24} aria-hidden="true" />
          ) : (
            <ArrowRight aria-hidden="true" />
          )
        }
      />
    );
  };
  return (
    <section
      className={`settings-overview ${styles.page}`}
      aria-labelledby="settings-title"
    >
      <div className={web ? "compact-page-title" : undefined}>
        <div>
          {!mobile && !web && <span>{m("settingsTitle")}</span>}
          <h1 id="settings-title">{m("settingsTitle")}</h1>
          {!mobile && !web && <p>{m("settingsOverviewHelp")}</p>}
        </div>
      </div>
      {web || mobile ? (
        <div className={web ? styles.directory : styles.page}>
          {groups.map((group) => (
            <section
              className={styles.group}
              key={group.key}
              aria-labelledby={`settings-group-${group.key}`}
            >
              <h2 id={`settings-group-${group.key}`}>
                {web && group.key === "workspace"
                  ? copy.workspace
                  : m(group.labelKey)}
              </h2>
              <div className={web ? styles.entries : styles.page}>
                {group.areas.map(renderCard)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className={mobile ? styles.page : styles.grid}>
          {sections.map(renderCard)}
        </div>
      )}
    </section>
  );
}
