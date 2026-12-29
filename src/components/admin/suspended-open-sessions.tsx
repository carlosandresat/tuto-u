"use client";

import { useState } from "react";
import { cancelSuspendedTutorSession } from "@/actions/suspensions";
import {
  CancelReasonField,
  ConfirmDialog,
  describeCancelEffect,
} from "@/components/open-sessions/action-dialogs";
import { Button } from "@/components/ui/button";
import { APP_TIME_ZONE_LABEL, formatAppDateTime } from "@/lib/app-time";
import type { ModeratedAccount } from "@/lib/moderated-account";

type OpenSession = ModeratedAccount["openSessions"][number];

function CancelDialog({ session, onChange }: { session: OpenSession; onChange?: () => void }) {
  const [reason, setReason] = useState("");
  const { id, courseName, startsAt, attendeeCount } = session;
  const when = formatAppDateTime(startsAt);
  return (
    <ConfirmDialog
      trigger={
        <Button
          variant="outline"
          size="sm"
          aria-label={`Cancelar la tutoría de ${courseName} del ${when}`}
        >
          Cancelar tutoría
        </Button>
      }
      title={`¿Cancelar la tutoría de ${courseName}?`}
      description={`${when} - ${APP_TIME_ZONE_LABEL}. ${describeCancelEffect(attendeeCount)}`}
      confirmLabel="Cancelar tutoría"
      destructive
      run={() => cancelSuspendedTutorSession(id, reason)}
      onSettled={onChange}
      successTitle="Cancelaste la tutoría"
      errorTitle="La tutoría no se canceló"
    >
      {attendeeCount > 0 && (
        <>
          <CancelReasonField value={reason} onChange={setReason} />
          <p className="text-sm text-muted-foreground">
            El correo dice que la canceló el equipo de Tuto-U. No menciones la suspensión.
          </p>
        </>
      )}
    </ConfirmDialog>
  );
}

/** Tutorías abiertas por empezar de una cuenta suspendida, para que un admin las cancele. */
export function SuspendedOpenSessions({
  sessions,
  onChange,
}: {
  sessions: OpenSession[];
  onChange?: () => void;
}) {
  if (sessions.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="font-medium">Tutorías abiertas que publicó</p>
      <ul className="space-y-2">
        {sessions.map((session) => (
          <li key={session.id} className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="break-words">{session.courseName}</p>
              <p className="text-muted-foreground">
                {formatAppDateTime(session.startsAt)} ·{" "}
                {session.attendeeCount === 1 ? "1 inscrito" : `${session.attendeeCount} inscritos`}
              </p>
            </div>
            <CancelDialog session={session} onChange={onChange} />
          </li>
        ))}
      </ul>
    </div>
  );
}
