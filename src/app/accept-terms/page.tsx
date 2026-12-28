import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/actions/logout";
import { AcceptTermsForm } from "@/components/legal/accept-terms-form";
import { PageContainer } from "@/components/page-container";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getTermsStatus } from "@/data/terms";
import { TERMS_CHANGES } from "@/lib/legal";
import { ACCOUNT_ROUTE, CALLBACK_URL_PARAM, safeCallbackUrl } from "@/routes";

export const metadata: Metadata = {
  title: "Acepta los Términos | Tuto-U",
};

// proxy.ts manda aquí a las cuentas con sesión que no han aceptado la versión vigente.
export default async function AcceptTermsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const callbackUrl = safeCallbackUrl((await searchParams)[CALLBACK_URL_PARAM]);

  const status = await getTermsStatus();
  if (status === "accepted") {
    redirect(callbackUrl);
  }

  return (
    <PageContainer
      size="default"
      clearNavbar={false}
      className="min-h-screen justify-center"
    >
      <Image src="/images/logo.png" alt="logo" width={60} height={60} className="mb-12 w-16" />
      <Card className="w-full max-w-screen-sm">
        <CardHeader>
          <CardTitle>Antes de continuar</CardTitle>
          <CardDescription>
            {status === "outdated" ? "Actualizamos" : "Publicamos"} los Términos y Condiciones y la
            Política de Privacidad de Tuto-U. Léelos y acéptalos para seguir usando tu cuenta. Solo
            te lo volveremos a pedir si hay cambios importantes.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {status === "outdated" && (
            <div className="space-y-2 text-sm">
              <h2 className="font-semibold">Qué cambió</h2>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {TERMS_CHANGES.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            </div>
          )}
          <AcceptTermsForm callbackUrl={callbackUrl} />
        </CardContent>
        <CardFooter className="flex-col items-start gap-4 border-t pt-6 text-sm text-muted-foreground">
          <p>
            Si no estás de acuerdo, puedes cerrar sesión o{" "}
            <Link href={ACCOUNT_ROUTE} className="underline underline-offset-4">
              descargar tus datos y eliminar tu cuenta
            </Link>
            .
          </p>
          <form action={logout}>
            <Button type="submit" variant="outline" size="sm">
              Cerrar sesión
            </Button>
          </form>
        </CardFooter>
      </Card>
    </PageContainer>
  );
}
