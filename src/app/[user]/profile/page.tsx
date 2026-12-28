import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ArrowLeft, Calendar } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getUserNameByUsername, getUserProfile } from "@/data/profile";
import { ClientAvailabilitySchedule } from "@/components/client-time-badges";
import { PageContainer } from "@/components/page-container";
import { MentorBadge } from "@/components/mentor-badge";
import { ModalityBadge } from "@/components/modality-badge";
import { TutorRating } from "@/components/session-request/tutor-summary";
import { CALLBACK_URL_PARAM } from "@/routes";

const durationTranslationMap: Record<string, string> = {
  "0.5h": "30 minutos",
  "1h": "1 hora",
  "1.5h": "1 hora 30 minutos",
  "2h": "2 horas",
  "2.5h": "2 horas 30 minutos",
  "3h": "3 horas",
};

type Props = {
  params: Promise<{ user: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // read route params
  const resolvedParams = await params;
  const user = await getUserNameByUsername(resolvedParams.user);
  const title = `${user} | Tuto-U`;
  const description = `Visita el perfil de ${user}. Conoce su progreso en Tuto-U.`;
  // fetch data

  return {
    title: title,
    description: description,
    openGraph: {
      title: title,
      description: description,
      images: [
        {
          url: "/images/profile-og.png",
          width: 1200,
          height: 630,
          alt: `Perfil de ${user}`,
        },
      ],
    },
  };
}

export default async function Page({ params }: Props) {
  const resolvedParams = await params;
  const session = await auth();
  const tutorData = await getUserProfile(resolvedParams.user);
  if (tutorData.error !== undefined) {
    if (tutorData.requiresSession) {
      const callbackUrl = encodeURIComponent(`/${resolvedParams.user}/profile`);
      redirect(`/auth/login?${CALLBACK_URL_PARAM}=${callbackUrl}`);
    }
    return (
      <PageContainer size="xl" clearNavbar={false} className="space-y-6 min-h-screen">
        <Button variant="link" asChild>
          <Link
            href={session?.user ? "/home" : "/"}
            className="absolute top-0 left-0 mt-6"
          >
            <ArrowLeft className="mr-2" /> Regresar
          </Link>
        </Button>
        <h1 className="scroll-m-20 text-4xl font-extrabold tracking-tight lg:text-5xl mt-16 w-full text-left">
          Usuario no encontrado
        </h1>
      </PageContainer>
    );
  }

  // Mismo criterio que la sección "Resumen de Tutor": sin asignaturas, precios
  // ni horario, el usuario no se muestra como tutor.
  const isTutor =
    tutorData.courses.length > 0 ||
    tutorData.pricing.length > 0 ||
    tutorData.availability.length > 0;

  return (
    <PageContainer size="xl" clearNavbar={false} className="space-y-6">
      <Button variant="link" className="self-start px-0" asChild>
        <Link href={session?.user ? "/home" : "/"}>
          <ArrowLeft className="mr-2" /> Regresar
        </Link>
      </Button>

      <h1 className="scroll-m-20 text-4xl font-extrabold tracking-tight lg:text-5xl w-full text-left">
        Perfil de Usuario
      </h1>

      <Card className="w-full max-w-screen-xl">
        <CardHeader className="flex flex-col sm:flex-row items-center space-y-4 sm:space-y-0 sm:space-x-4">
          <Avatar className="w-24 h-24">
            <AvatarImage
              src={`${process.env.NEXT_PUBLIC_BLOB_STORAGE_URL}/profile-pictures/${tutorData.profilePic}`}
              alt={tutorData.name}
            />
            <AvatarFallback>
              {tutorData.name
                .split(" ")
                .map((n) => n[0])
                .join("")}
            </AvatarFallback>
          </Avatar>
          <div className="text-center sm:text-left">
            <CardTitle className="text-2xl font-bold">
              {tutorData.name}
            </CardTitle>
            {isTutor && (
              <div className="mt-1 flex justify-center sm:justify-start">
                <TutorRating
                  rating={tutorData.rating?.rating ?? null}
                  reviews={tutorData.rating?.reviews ?? 0}
                />
              </div>
            )}
            {(tutorData.isMentor || isTutor) && (
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-2">
                {tutorData.isMentor && <MentorBadge />}
                {isTutor && <ModalityBadge modality={tutorData.sessionModality} />}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <p className="leading-relaxed">{tutorData.description}</p>
        </CardContent>
      </Card>
      <h2 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight">
        Resumen de Tutor
      </h2>
      {!isTutor ? (
        <p className="text-center">
          Este usuario no posee información como tutor
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-screen-xl">
            <Card>
              <CardHeader>
                <CardTitle>Asignaturas</CardTitle>
              </CardHeader>
              <CardContent>
                {tutorData.courses.length === 0 && (
                  <p className="text-center">No hay asignaturas disponibles</p>
                )}
                <ul className="ml-6 list-disc [&>li]:mt-2">
                  {tutorData.courses.map((course, index) => (
                    <li key={index}>{course.name}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Precios</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {tutorData.pricing.length === 0 && (
                    <p className="text-center">No hay precios disponibles</p>
                  )}
                  {tutorData.pricing.map((slot, index) => (
                    <li
                      key={index}
                      className="flex justify-between items-center"
                    >
                      <span>{durationTranslationMap[slot.duration] || slot.duration}</span>
                      <Badge variant="outline">${slot.price.toFixed(2)}</Badge>
                    </li>
                  ))}
                </ul>
                {tutorData.isMentor && tutorData.pricing.length > 0 && (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Gratis en cursos de nivelación.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
          <Card className="w-full max-w-screen-xl">
            <CardHeader>
              <CardTitle>Horario</CardTitle>
            </CardHeader>
            {tutorData.availability.length === 0 ? (
              <CardContent>
                <p className="text-center text-muted-foreground">No hay horario disponible</p>
              </CardContent>
            ) : (
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <ClientAvailabilitySchedule availability={tutorData.availability} />
              </CardContent>
            )}
          </Card>
          {tutorData.courses.length !== 0 &&
            tutorData.pricing.length !== 0 &&
            tutorData.availability.length !== 0 && (
              <Button size="lg" asChild>
                <Link href={`/${resolvedParams.user}/request`}>
                  <Calendar className="mr-2 h-4 w-4" /> ¡Solicita una tutoría!
                </Link>
              </Button>
            )}
        </>
      )}
    </PageContainer>
  );
}
