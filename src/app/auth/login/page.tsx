"use client";

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import Image from "next/image";
import { LoginForm } from "@/components/login-form";
import { PageContainer } from "@/components/page-container";
import { Suspense } from "react";

export default function Login() {
  return (
    <PageContainer size="default" clearNavbar={false} className="flex min-h-screen flex-col items-center justify-center p-8">
      <Link href="/" className="absolute top-0 left-0 p-6">
        <Button variant="link">
          <ArrowLeft className="mr-2" /> Regresar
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
          <CardTitle>Login</CardTitle>
          <CardDescription>Ingresa tus credenciales</CardDescription>
        </CardHeader>
        <CardContent>
          {/* LoginForm usa useSearchParams: Next 16 exige un límite de Suspense. */}
          <Suspense>
            <LoginForm />
          </Suspense>
        </CardContent>
        <CardFooter className="justify-center space-x-2 flex-col md:flex-row">
          <Link href="/auth/register">
            <Button variant="link">¿No tienes cuenta?</Button>
          </Link>
          <Separator orientation="vertical" className="hidden md:block h-8" />

          <Link href="/auth/reset">
            <Button variant="link">¿Olvidaste la contraseña?</Button>
          </Link>
        </CardFooter>
      </Card>
    </PageContainer>
  );
}
