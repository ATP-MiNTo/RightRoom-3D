import type { ReactNode } from 'react';

/** 16 px line icons in the text colour. They are decoration: the button or label names itself. */
function Icon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

type P = { className?: string };
const icon = (paths: ReactNode) =>
  function NamedIcon({ className }: P) {
    return <Icon className={className}>{paths}</Icon>;
  };

export const SelectIcon = icon(<path d="M3.5 2.5v10l2.8-2.6 1.9 3.8 2-1-1.9-3.7 3.8-.3z" />);
export const WallIcon = icon(<path d="M2 3.5h12v9H2zM2 8h12M8 3.5V8M5 8v4.5M11 8v4.5" />);
export const DoorIcon = icon(<path d="M4 14V2.5h8V14M2 14h12M9.5 8.5v.5" />);
export const WindowIcon = icon(<path d="M2.5 2.5h11v11h-11zM8 2.5v11M2.5 8h11" />);
export const ColumnIcon = icon(<path d="M4 2.5h8M4 13.5h8M5.5 2.5v11M10.5 2.5v11" />);
export const BeamIcon = icon(<path d="M2 5h12v3H2zM4 8v5M12 8v5" />);
export const CeilingIcon = icon(<path d="M2 3h12M4 3v3M12 3v3M4 6h8M8 9v4M6 11l2-2 2 2" />);
export const MeasureIcon = icon(<path d="M2 5.5h12v5H2zM5 5.5V8M8 5.5v3M11 5.5V8" />);
export const UndoIcon = icon(<path d="M5.5 3 2.5 6l3 3M2.5 6H10a3.5 3.5 0 0 1 0 7H7" />);
export const RedoIcon = icon(<path d="m10.5 3 3 3-3 3M13.5 6H6a3.5 3.5 0 0 0 0 7h3" />);
export const LogIcon = icon(<path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" />);
export const ExportIcon = icon(<path d="M8 10V2.5M5 5l3-3 3 3M2.5 10v3.5h11V10" />);
export const ObjectIcon = icon(<path d="M8 1.8 14 5v6l-6 3.2L2 11V5zM2 5l6 3 6-3M8 8v6" />);
export const MaterialsIcon = icon(<path d="M2.5 2.5h5v5h-5zM8.5 8.5h5v5h-5zM11 2.5v5M8.5 5h5" />);
export const LightingIcon = icon(
  <path d="M6 12h4M6.5 14h3M5.5 9.5a4 4 0 1 1 5 0c-.4.4-.5.9-.5 1H6c0-.1-.1-.6-.5-1z" />,
);
export const SunIcon = icon(
  <>
    <circle cx="8" cy="8" r="3" />
    <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" />
  </>,
);
export const MoonIcon = icon(<path d="M13 9.6A5.5 5.5 0 0 1 6.4 3a5.5 5.5 0 1 0 6.6 6.6Z" />);
export const CloseIcon = icon(<path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />);
export const SwapIcon = icon(<path d="M2.5 5.5h11L11 3M13.5 10.5h-11L5 13" />);
export const MaximiseIcon = icon(<path d="M3 3h10v10H3z" />);
export const RestoreIcon = icon(<path d="M3 6h7v7H3zM6 6V3h7v7h-3" />);
export const PopOutIcon = icon(<path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v4h-9v-9h4" />);
export const DockIcon = icon(<path d="M11.5 7H7V2.5M7 7l6-4.5M11.5 9.5v4h-9v-9h2" />);
export const UpIcon = icon(<path d="M8 13V3M4 7l4-4 4 4" />);
export const DownIcon = icon(<path d="M8 3v10M4 9l4 4 4-4" />);
export const HistoryIcon = icon(
  <>
    <circle cx="8" cy="8" r="6.25" />
    <path d="M8 4.5V8l2.5 1.5" />
  </>,
);
