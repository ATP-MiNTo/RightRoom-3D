import type { HTMLAttributes, ReactNode } from 'react';
import { CloseIcon } from './icons';

interface DialogProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Accessible name of the dialog. */
  label: string;
  /** Heading shown at the top left. */
  title: ReactNode;
  onClose: () => void;
  closeTestId?: string;
  closeDisabled?: boolean;
  /** Right-aligned actions under the body. */
  footer?: ReactNode;
}

/**
 * The frame every dialog shares: the title and a Close button on top, a body that scrolls and an
 * optional footer of actions. Other props (test id, key and drag handlers) go to the dialog
 * element; what Escape does is up to the dialog that uses it.
 */
export function Dialog({
  label,
  title,
  onClose,
  closeTestId,
  closeDisabled,
  footer,
  className,
  children,
  ...rest
}: DialogProps) {
  return (
    <div
      className={className ? `dialog ${className}` : 'dialog'}
      role="dialog"
      aria-label={label}
      {...rest}
    >
      <div className="dialog-head">
        <h3>{title}</h3>
        <button
          type="button"
          className="icon-button"
          title="Close"
          data-testid={closeTestId}
          disabled={closeDisabled}
          onClick={onClose}
        >
          <CloseIcon />
          <span className="sr-only">Close</span>
        </button>
      </div>
      <div className="dialog-body">{children}</div>
      {footer && <div className="dialog-foot">{footer}</div>}
    </div>
  );
}
