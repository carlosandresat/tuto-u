import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cancelSession } from "@/actions/sessions-data";
import { toast } from "@/components/ui/use-toast";

export function CancelDialog({
  sessionId,
  setState,
}: {
  sessionId: number;
  setState: any;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button className="w-full md:w-auto" variant="secondary">
          Cancelar
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Confirma cancelación</DialogTitle>
        </DialogHeader>
        <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
          ¿Estás seguro de que deseas cancelar la tutoría?
        </h4>

        <DialogFooter className="sm:justify-end flex flex-col">
          <DialogClose asChild>
            <Button
              variant="destructive"
              onClick={async () => {
                const res = await cancelSession(sessionId);
                if ("error" in res) {
                  toast({
                    variant: "destructive",
                    title: "La sesión no se canceló",
                    description: res.error,
                  });
                  return;
                }
                setState("canceled");
                window.location.reload();
              }}
            >
              Cancelar
            </Button>
          </DialogClose>
          <DialogClose asChild>
            <Button type="button" variant="secondary">
              Cerrar
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
