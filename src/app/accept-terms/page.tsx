import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { logout } from "@/actions/logout";
import { AcceptTermsForm } from "@/components/legal/accept-terms-form";
import { ContactEmailLink } from "@/components/legal/legal-document";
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
import { hasAcceptedTerms } from "@/data/terms";
import { CALLBACK_URL_PARAM, safeCallbackUrl } from "@/routes";

export const metadata: Metadata = {
  title: "Acepta los Términos | Tuto-U",
};

// proxy.ts manda aquí a las cuentas con sesión que todavía no han aceptado.
export default async function AcceptTermsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const callbackUrl = safeCallbackUrl((await searchParams)[CALLBACK_URL_PARAM]);

  if (await hasAcceptedTerms()) {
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
            Publicamos los Términos y Condiciones y la Política de Privacidad de Tuto-U. Léelos y
            acéptalos para seguir usando tu cuenta. Solo te lo pediremos esta vez.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AcceptTermsForm callbackUrl={callbackUrl} />
        </CardContent>
        <CardFooter className="flex-col items-start gap-4 border-t pt-6 text-sm text-muted-foreground">
          <p>
            Si no estás de acuerdo, puedes cerrar sesión o pedir que eliminemos tu cuenta escribiendo
            a <ContactEmailLink />.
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
