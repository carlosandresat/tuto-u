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
import { RateForm } from "@/components/rate-form";

export function RateDialog({
  buttonText,
  role,
  sessionId,
}: {
  buttonText: string;
  role: string;
  sessionId: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>{buttonText}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Califica la tutoría</DialogTitle>
        </DialogHeader>
        <RateForm role={role} sessionId={sessionId} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
