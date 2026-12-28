"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { Menu, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetClose,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

import { logout } from "@/actions/logout";

// `showMentorsLink` lo decide el layout (servidor) con isCurrentUserMentorAdmin();
// este componente es cliente y no puede consultar el rol. Mostrar el enlace no
// da acceso: /mentors vuelve a comprobar el rol.
export function HomeNavbar({ showMentorsLink = false }: { showMentorsLink?: boolean }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return (
    <header className="flex items-center justify-between p-6 md:p-4 fixed top-0 left-0 right-0 bg-background z-10 border-b ">
      <div className="lg:hidden">
        {mounted ? (
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" aria-label="Menu Button">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-auto">
              <SheetHeader className="sr-only">
                <SheetTitle>Menú de Navegación</SheetTitle>
                <SheetDescription>
                  Accede a las distintas secciones de Tuto-U
                </SheetDescription>
              </SheetHeader>
              <div className="flex flex-col items-center justify-center py-4 gap-8 mt-6 px-6">
                <Link
                  href="/home"
                  className="mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
                >
                  <SheetClose>Inicio</SheetClose>
                </Link>
                <Link
                  href="/home/myprofile"
                  className="mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
                >
                  <SheetClose>Mi Perfil</SheetClose>
                </Link>
                <Link
                  href="/home/achievements"
                  className="mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
                >
                  <SheetClose>Logros</SheetClose>
                </Link>

                <Link
                  href="/home/history"
                  className="mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
                >
                  <SheetClose>Historial</SheetClose>
                </Link>

                <Link
                  href="/home/open-sessions"
                  className="mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
                >
                  <SheetClose>Tutorías abiertas</SheetClose>
                </Link>

                <Link
                  href="/home/tutors"
                  className="mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
                >
                  <SheetClose>Tutores</SheetClose>
                </Link>

                <Link
                  href="/home/students"
                  className="mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
                >
                  <SheetClose>Estudiantes</SheetClose>
                </Link>

                {showMentorsLink && (
                  <Link
                    href="/mentors"
                    className="mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
                  >
                    <SheetClose>Mentores</SheetClose>
                  </Link>
                )}
              </div>
            </SheetContent>
          </Sheet>
        ) : (
          <Button variant="outline" aria-label="Menu Button" disabled>
            <Menu />
          </Button>
        )}
      </div>

      <Link href="/home" className="flex items-center gap-6">
        <Image
          src="/images/logo.png"
          alt="logo"
          width={60}
          height={60}
          className="w-12 lg:w-16"
        />
        <h2 className="text-3xl font-semibold tracking-tight hidden lg:block">
          Tuto-U
        </h2>
      </Link>

      <nav className="navbar hidden lg:block">
        <Link
          href="/home"
          className="mx-2 xl:mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
        >
          Inicio
        </Link>
        <Link
          href="/home/myprofile"
          className="mx-2 xl:mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
        >
          Mi Perfil
        </Link>
        <Link
          href="/home/achievements"
          className="mx-2 xl:mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
        >
          Logros
        </Link>

        <Link
          href="/home/history"
          className="mx-2 xl:mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
        >
          Historial
        </Link>

        <Link
          href="/home/open-sessions"
          className="mx-2 xl:mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
        >
          Tutorías abiertas
        </Link>

        <Link
          href="/home/tutors"
          className="mx-2 xl:mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
        >
          Tutores
        </Link>

        <Link
          href="/home/students"
          className="mx-2 xl:mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
        >
          Estudiantes
        </Link>

        {showMentorsLink && (
          <Link
            href="/mentors"
            className="mx-2 xl:mx-4 hover:border-b hover:border-solid hover:border-black dark:hover:border-white hover:pb-2"
          >
            Mentores
          </Link>
        )}
      </nav>
      <form action={logout}>
        <Button type="submit" aria-label="Logout Button">
          <LogOut />
        </Button>
      </form>
    </header>
  );
}
