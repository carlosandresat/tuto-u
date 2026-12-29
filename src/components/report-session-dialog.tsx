"use client";

import { useState } from "react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ReportSessionForm } from "@/components/report-session-form";

export function ReportSessionDialog({
  buttonText,
  sessionId,
}: {
  buttonText: string;
  sessionId: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">{buttonText}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Reportar tutoría</DialogTitle>
        </DialogHeader>
        <ReportSessionForm sessionId={sessionId} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
