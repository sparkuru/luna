import {
  ActionIcon,
  Button,
  CloseButton,
  Checkbox,
  createTheme,
  DEFAULT_THEME,
  Drawer,
  Input,
  InputBase,
  InputWrapper,
  MantineProvider,
  Modal,
  ModalRoot,
  SegmentedControl,
  TextInput,
  Select,
} from "@mantine/core";
import { MonthPickerInput, DatePickerInput } from "@mantine/dates";
import classes from "./theme.module.css";
import type { PropsWithChildren } from "react";

// Keep scroll event isolation, but leave the scrollbar to theme.css. The
// default scrollbar helper creates a <style> element blocked by style-src.
const overlayDefaults = { removeScrollProps: { removeScrollBar: false } };
const overlayStyles = { title: classes.overlayTitle! };
const indigo = DEFAULT_THEME.colors.indigo;

export const lunaTheme = createTheme({
  primaryColor: "indigo",
  colors: {
    indigo: [
      indigo[0], indigo[1], indigo[2], indigo[3], indigo[4], indigo[5],
      "#4f46e5", "#4338ca", "#3730a3", "#312e81",
    ],
  },
  defaultRadius: "md",
  fontFamily: "system-ui, sans-serif",
  respectReducedMotion: true,
  components: {
    Button: Button.extend({
      defaultProps: { size: "lg" },
      classNames: { root: classes.button!, label: classes.label! },
    }),
    Checkbox: Checkbox.extend({
      classNames: {
        body: classes.checkbox!,
        label: classes.control!,
        description: classes.hint!,
        error: classes.hint!,
      },
    }),
    ActionIcon: ActionIcon.extend({ defaultProps: { size: "xl" } }),
    CloseButton: CloseButton.extend({ defaultProps: { size: "xl" } }),
    Input: Input.extend({ defaultProps: { size: "lg" }, classNames: { input: classes.control! } }),
    InputWrapper: InputWrapper.extend({
      classNames: {
        label: classes.fieldLabel!,
        description: classes.hint!,
        error: classes.hint!,
      },
    }),
    InputBase: InputBase.extend({ defaultProps: { size: "lg" } }),
    SegmentedControl: SegmentedControl.extend({
      defaultProps: { size: "xl" },
      classNames: { label: classes.fieldLabel! },
    }),
    TextInput: TextInput.extend({ defaultProps: { size: "lg" } }),
    Select: Select.extend({ defaultProps: { size: "lg" } }),
    DatePickerInput: DatePickerInput.extend({ defaultProps: { size: "lg" } }),
    MonthPickerInput: MonthPickerInput.extend({ defaultProps: { size: "lg" } }),
    Modal: Modal.extend({ defaultProps: overlayDefaults, classNames: overlayStyles }),
    ModalRoot: ModalRoot.extend({ defaultProps: overlayDefaults }),
    Drawer: Drawer.extend({ defaultProps: overlayDefaults, classNames: overlayStyles }),
  },
});

export function LunaThemeProvider({ children }: PropsWithChildren) {
  // Static variables and layout media queries keep both hosts free of
  // runtime style sheets. Avoid Mantine's responsive style props here.
  return (
    <MantineProvider
      theme={lunaTheme}
      forceColorScheme="light"
      withCssVariables={false}
      withGlobalClasses={false}
    >
      {children}
    </MantineProvider>
  );
}
