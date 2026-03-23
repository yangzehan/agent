import type { KeyboardEvent, MouseEvent } from "react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";

type DateTimePickerFieldProps = {
  label: string;
  value?: string;
  placeholder: string;
  clearLabel: string;
  timeLabel: string;
  onChange: (value?: string) => void;
};

function parseLocalDateTime(value?: string) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value.replace(" ", "T"));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function formatLocalDateTime(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function normalizeTypedDateTime(value: string) {
  const normalized = value.trim().replace(" ", "T");
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized) ? normalized : undefined;
}

export function DateTimePickerField({
  label,
  value,
  placeholder,
  clearLabel,
  timeLabel,
  onChange,
}: DateTimePickerFieldProps) {
  const selected = parseLocalDateTime(value);

  return (
    <div className="grid gap-2 text-sm">
      <span className="font-medium text-[color:var(--text)]">{label}</span>
      <div className="date-time-field">
        <DatePicker
          selected={selected}
          onChange={(date: Date | null) => onChange(date ? formatLocalDateTime(date) : undefined)}
          onChangeRaw={(event?: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
            const input = event?.target as HTMLInputElement | null | undefined;
            const nextValue = input ? normalizeTypedDateTime(input.value) : undefined;
            onChange(nextValue);
          }}
          showTimeInput
          timeInputLabel={timeLabel}
          dateFormat="yyyy-MM-dd HH:mm"
          placeholderText={placeholder}
          ariaLabelledBy={undefined}
          ariaLabel={label}
          className="input date-time-input"
          calendarClassName="platform-datepicker"
          popperClassName="platform-datepicker-popper"
          showPopperArrow={false}
        />
        {value ? (
          <button type="button" className="date-time-clear" aria-label={clearLabel} onClick={() => onChange(undefined)}>
            ×
          </button>
        ) : null}
      </div>
    </div>
  );
}
