"use client";

import { useState, useTransition } from "react";
import { deleteAcademicPeriod } from "@/actions/academic-periods";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/form-error";

export function DeletePeriodButton({ periodId, label }: { periodId: number; label: string }) {
  const [error, setError] = useState<string | undefined>("");
  const [isPending, startTransition] = useTransition();

  return (
    <div className="flex flex-col items-end gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={isPending}
        aria-label={`Eliminar periodo ${label}`}
        onClick={() =>
          startTransition(async () => {
            const response = await deleteAcademicPeriod(periodId);
            setError(response.error);
          })
        }
      >
        Eliminar
      </Button>
      <FormError message={error} />
    </div>
  );
}
