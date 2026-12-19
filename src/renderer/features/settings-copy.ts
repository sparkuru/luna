import type { AppLocale } from "../../shared/settings";

const englishAreas: Partial<
  Record<import("./settings-navigation").SettingsAreaKey, string>
> = {
  sync: "Cross-device sync",
  advanced: "Advanced sync",
  backup: "Encrypted backup & history import",
};
const english = {
  demo: "Demo",
  overview: "Settings overview",
  workspace: "Ledgers & preferences",
  areas: englishAreas,
  signedOut: "Signed out",
  current: "Current ledger",
  target: "Merge into",
  export: "Export backup",
  merge: "Merge backup",
  choose: "Choose file",
  pending: (count: number) => (count ? `${count} pending` : "No conflicts"),
};
const chinese: typeof english = {
  demo: "示例",
  overview: "设置概览",
  workspace: "账本与偏好",
  areas: { sync: "跨设备同步", advanced: "高级同步", backup: "加密备份与流水导入" },
  signedOut: "未登录",
  current: "当前账本",
  target: "合并至",
  export: "导出备份",
  merge: "合并备份",
  choose: "选择文件",
  pending: (count: number) => (count ? `${count} 项待处理` : "无冲突"),
};

export function settingsCopy(locale: AppLocale) {
  return locale === "zh-CN" ? chinese : english;
}
