import Link from "next/link";
import { PageContainer } from "@/components/page-container";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <PageContainer size="default" className="min-h-screen justify-center gap-6 text-center">
      <p className="text-6xl font-extrabold tracking-tight">404</p>
      <h1 className="scroll-m-20 text-3xl font-semibold tracking-tight">
        Página no encontrada
      </h1>
      <p className="text-muted-foreground max-w-md">
        La página que buscas no existe o el usuario no está registrado en Tuto-U.
      </p>
      <Button asChild>
        <Link href="/">Volver al inicio</Link>
      </Button>
    </PageContainer>
  );
}
