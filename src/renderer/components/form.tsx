import { useRef, type ComponentProps, type PointerEvent as ReactPointerEvent } from "react";
import { Input, TextInput } from "@mantine/core";

type FieldProps = Omit<ComponentProps<typeof TextInput>, "label"> & { label: string; id: string };

// Mantine computes aria-invalid and aria-describedby after spreading input
// props. Preserve the shared, localized alert when no inline error is used.
function fieldFeedback(props: ComponentProps<typeof TextInput>) {
  const description = props["aria-describedby"] ?? props["aria-errormessage"];
  return {
    error: props.error ?? (props["aria-invalid"] === true || props["aria-invalid"] === "true"),
    ...(description ? { attributes: {
      ...props.attributes,
      input: { ...props.attributes?.input, "aria-describedby": description },
    } } : {}),
  };
}

/**
 * Keep date inputs keyboard-editable while making a successful native picker
 * call the primary pointer interaction for the whole labelled field.
 */
export function DateField({
  label,
  id,
  mobileDisplayValue,
  ...props
}: FieldProps & {
  mobileDisplayValue?: string | undefined;
}) {
  const pickerOpenedOnPointerDown = useRef(false);

  const openPicker = (event: ReactPointerEvent<HTMLDivElement>) => {
    pickerOpenedOnPointerDown.current = false;
    if (event.button !== 0) return;
    const input = event.currentTarget.querySelector<HTMLInputElement>(
      'input[type="date"]',
    );
    if (input === null || input.disabled) return;
    const showPicker = (
      input as HTMLInputElement & { showPicker?: () => void }
    ).showPicker;
    if (typeof showPicker !== "function") return;
    try {
      showPicker.call(input);
      pickerOpenedOnPointerDown.current = true;
      // Once showPicker succeeds, prevent segment selection from replacing the
      // native calendar interaction. Missing/rejected APIs keep the fallback.
      event.preventDefault();
    } catch {
      input.focus({ preventScroll: true });
    }
  };

  return (
    <Input.Wrapper id={id} label={label}
      className={
        mobileDisplayValue === undefined
          ? "field date-picker-field"
          : "field date-picker-field date-picker-field--mobile-value"
      }
      onPointerDownCapture={openPicker}
      onClickCapture={(event) => {
        if (!pickerOpenedOnPointerDown.current) return;
        event.preventDefault();
        pickerOpenedOnPointerDown.current = false;
      }}
    >
      <TextInput id={id} {...props} {...fieldFeedback(props)} />
      {mobileDisplayValue !== undefined && (
        <span className="date-picker-mobile-value" aria-hidden="true">
          {mobileDisplayValue}
        </span>
      )}
    </Input.Wrapper>
  );
}

export function Field({
  label,
  id,
  ...props
}: FieldProps) {
  if (props.type === "date") return <DateField label={label} id={id} {...props} />;
  return <TextInput className="field" label={label} id={id} {...props} {...fieldFeedback(props)} />;
}
