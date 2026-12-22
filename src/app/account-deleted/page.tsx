import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/page-container";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Cuenta eliminada | Tuto-U",
  robots: { index: false },
};

export default function AccountDeletedPage() {
  return (
    <PageContainer size="default" clearNavbar={false} className="min-h-screen justify-center">
      <Card className="w-full max-w-screen-sm">
        <CardHeader>
          <CardTitle>Tu cuenta fue eliminada</CardTitle>
          <CardDescription>
            Gracias por haber sido parte de Tuto-U. Si algún día quieres volver, puedes crear una
            cuenta nueva con tu correo institucional.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild>
            <Link href="/">Ir al inicio</Link>
          </Button>
        </CardFooter>
      </Card>
    </PageContainer>
  );
}
