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
import { acceptSession } from "@/actions/sessions-data";
import { toast } from "@/components/ui/use-toast";

export function AcceptDialog({
  sessionId,
  setState,
}: {
  sessionId: number;
  setState: any;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Aceptar</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Confirma aceptación</DialogTitle>
        </DialogHeader>
        <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
          ¿Estás seguro de que deseas aceptar la tutoría?
        </h4>

        <DialogFooter className="sm:justify-end flex flex-col">
          <DialogClose asChild>
            <Button
              onClick={async () => {
                const res = await acceptSession(sessionId);
                if ("error" in res) {
                  toast({
                    variant: "destructive",
                    title: "La sesión no se aceptó",
                    description: res.error,
                  });
                  return;
                }
                setState("accepted");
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
