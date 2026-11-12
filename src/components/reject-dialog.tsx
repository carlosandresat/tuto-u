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
import { rejectSession } from "@/actions/sessions-data";
import { toast } from "@/components/ui/use-toast";

export function RejectDialog({
  sessionId,
  setState,
}: {
  sessionId: number;
  setState: any;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">Rechazar</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Confirmar rechazo</DialogTitle>
        </DialogHeader>
        <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
          ¿Estás seguro de que deseas rechazar la tutoría?
        </h4>

        <DialogFooter className="sm:justify-end flex flex-col">
          <DialogClose asChild>
            <Button
              variant="destructive"
              onClick={async () => {
                const res = await rejectSession(sessionId);
                if ("error" in res) {
                  toast({
                    variant: "destructive",
                    title: "La sesión no se rechazó",
                    description: res.error,
                  });
                  return;
                }
                setState("rejected");
                window.location.reload();
              }}
            >
              Aceptar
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
