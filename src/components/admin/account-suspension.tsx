import { LiftSuspensionDialog } from "@/components/admin/lift-suspension-dialog";
import { SuspendAccountDialog } from "@/components/admin/suspend-account-dialog";
import { SuspendedOpenSessions } from "@/components/admin/suspended-open-sessions";
import { Badge } from "@/components/ui/badge";
import { APP_TIME_ZONE_LABEL, formatAppDateTime } from "@/lib/app-time";
import type { ModeratedAccount } from "@/lib/moderated-account";

/** Suspensión vigente de una cuenta y el botón para suspenderla o levantarla. */
export function AccountSuspension({
  account,
  onChange,
}: {
  account: ModeratedAccount;
  /** Tras un cambio, para quien guarda la cuenta en su propio estado. */
  onChange?: () => void;
}) {
  const { id, name, suspension, openSessions, suspensionBlocker } = account;

  if (suspension) {
    return (
      <div className="space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="destructive">Suspendida</Badge>
          <span className="text-muted-foreground">
            {suspension.until
              ? `Hasta el ${formatAppDateTime(suspension.until)} - ${APP_TIME_ZONE_LABEL}`
              : "Sin fecha final"}
          </span>
        </div>
        {suspension.reason && <p className="break-words">Motivo: {suspension.reason}</p>}
        <SuspendedOpenSessions sessions={openSessions} onChange={onChange} />
        <LiftSuspensionDialog userId={id} name={name} onChange={onChange} />
      </div>
    );
  }

  return suspensionBlocker ? (
    <p className="text-sm text-muted-foreground">{suspensionBlocker}</p>
  ) : (
    <SuspendAccountDialog userId={id} name={name} onChange={onChange} />
  );
}
