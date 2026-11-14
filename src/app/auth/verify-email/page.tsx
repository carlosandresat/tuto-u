import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { VerifyEmailForm } from "@/components/verify-email-form";
import { PageContainer } from "@/components/page-container";
import { getPendingVerificationEmail } from "@/lib/verification-cookie";
import { CALLBACK_URL_PARAM, DEFAULT_LOGIN_REDIRECT, safeCallbackUrl } from "@/routes";

const maskEmail = (email: string) => {
  const [local, domain] = email.split("@");
  if (!domain || local.length <= 2) {
    return email;
  }
  return `${local[0]}${"*".repeat(local.length - 2)}${local[local.length - 1]}@${domain}`;
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // La página a la que volver tras el login viaja como query param (no en la
  // cookie firmada: no es un secreto y safeCallbackUrl ya la valida en cada
  // salto). Se limpia aquí y otra vez en login().
  const callbackUrl = safeCallbackUrl((await searchParams)[CALLBACK_URL_PARAM]);
  const loginHref =
    callbackUrl === DEFAULT_LOGIN_REDIRECT
      ? "/auth/login"
      : `/auth/login?${new URLSearchParams({ [CALLBACK_URL_PARAM]: callbackUrl })}`;

  const email = await getPendingVerificationEmail();

  if (!email) {
    redirect(loginHref);
  }

  return (
    <PageContainer size="default" clearNavbar={false} className="flex min-h-screen flex-col items-center justify-center p-8">
      <Link href={loginHref} className="absolute top-0 left-0 p-6">
        <Button variant="link">
          <ArrowLeft className="mr-2" /> Regresar al Login
        </Button>
      </Link>
      <Image
        src="/images/logo.png"
        alt="logo"
        width={60}
        height={60}
        className="w-16 mb-12"
      />
      <Card className="max-w-screen-sm w-full">
        <CardHeader>
          <CardTitle>Verifica tu correo</CardTitle>
          <CardDescription>
            Ingresa el código de 6 dígitos que enviamos a {maskEmail(email)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <VerifyEmailForm loginHref={loginHref} />
        </CardContent>
        <CardFooter className="justify-center">
          <Link href={loginHref}>
            <Button variant="link">Volver al inicio de sesión</Button>
          </Link>
        </CardFooter>
      </Card>
    </PageContainer>
  );
}
