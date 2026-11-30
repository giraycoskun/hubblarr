import { Button } from './ui';
import { Sheet } from './Sheet';

interface FileOption {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
  danger?: boolean;
  fileOption?: FileOption;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
  busy = false,
  danger = true,
  fileOption
}: ConfirmDialogProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="confirm-message">{message}</p>
      {fileOption ? (
        <label className="check-row">
          <input
            type="checkbox"
            checked={fileOption.checked}
            onChange={(event) => fileOption.onChange(event.target.checked)}
          />
          <span>{fileOption.label}</span>
        </label>
      ) : null}
    </Sheet>
  );
}
