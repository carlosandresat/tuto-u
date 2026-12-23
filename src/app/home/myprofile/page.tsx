import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import Link from "next/link";
import { AchievementCard } from "@/components/achievement-card";
import { ProfileBasicsForm } from "@/components/profile-basics-form";
import { PageContainer } from "@/components/page-container";

import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { ProfilePricingForm } from "@/components/profile-pricing-form";
import { ProfileModalityForm } from "@/components/profile-modality-form";
import { DEFAULT_SESSION_MODALITY } from "@/lib/session-modality";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ModeToggle } from "@/components/mode-toggle";
import { ProfileCoursesForm } from "@/components/profile-courses-form";
import { auth } from "@/auth";
import { ArrowLeft, Clock } from "lucide-react";
import {
  getUserPricing,
  getUserData,
  getUserCourses,
  getUserAvailability,
} from "@/data/user-configuration";
import { ProfileAvailabilityForm } from "@/components/profile-availability-form";
import { APP_TIME_ZONE_LABEL } from "@/lib/app-time";
import { ACCOUNT_ROUTE } from "@/routes";
import { getUserAchievements } from "@/actions/achievements-data";

export default async function MyProfile() {
  const session = await auth();
  const pricingConfig = await getUserPricing();
  const preCoursesConfig = await getUserCourses();
  const coursesConfig = preCoursesConfig.map((course) => course.courseId);
  const userBasicData = await getUserData();
  const userAvailability = await getUserAvailability();



  let initials;
  if (userBasicData && userBasicData.firstname && userBasicData.lastname) {
    initials = `${Array.from(userBasicData.firstname)[0]}${
      Array.from(userBasicData.lastname)[0]
    }`;
  }

  const achievements = await getUserAchievements(session?.user?.id || "");

  const courses = [
    { id: 17, course: "Nivelación: Fundamentos de Matemáticas" },
    { id: 18, course: "Nivelación: Física" },
    { id: 19, course: "Nivelación: Química" },
    { id: 20, course: "Nivelación: Redacción" },
    { id: 1, course: "Cálculo 1" },
    { id: 2, course: "Cálculo 2" },
    { id: 3, course: "Cálculo 3" },
    { id: 4, course: "Algebra Lineal" },
    { id: 5, course: "Química 1" },
    { id: 6, course: "Química 2" },
    { id: 7, course: "Física 1" },
    { id: 8, course: "Física 2" },
    { id: 9, course: "Biología 1" },
    { id: 10, course: "Biología 2" },
    { id: 11, course: "Ciencias de la Tierra" },
    { id: 12, course: "Probabilidad y Estadística" },
    { id: 13, course: "Introducción a la Programación" },
    { id: 14, course: "Ecuaciones Diferenciales" },
    { id: 15, course: "Métodos Numéricos" },
    { id: 16, course: "Inglés" },
    { id: 21, course: "Aplicaciones Web" },
  ];

  return (
    <>
      <PageContainer size="xl">
        <h1 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight w-full text-left">
          Mi Perfil
        </h1>

        <Button className="mt-8 self-start" asChild>
          <Link href={`/${userBasicData?.username}/profile`}>Ver perfil público</Link>
        </Button>

        <div className="flex w-full mt-8 flex-col gap-6">
          <Card className="w-full">
            <CardHeader>
              <Avatar className="w-24 h-24">
                <AvatarImage
                  src={`${process.env.NEXT_PUBLIC_BLOB_STORAGE_URL}/profile-pictures/${userBasicData?.image}`}
                />
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <CardTitle>{`${userBasicData?.firstname} ${userBasicData?.lastname}`}</CardTitle>
              <p>
                <span className="font-bold">Correo: </span>
                <a
                  href={`mailto:${userBasicData?.email}`}
                  className=" hover:border-b border-foreground"
                >
                  {userBasicData?.email}
                </a>
              </p>
              <ProfileBasicsForm
                descriptionConfig={userBasicData?.description || ""}
                whatsappConfig={userBasicData?.whatsapp || ""}
              ></ProfileBasicsForm>
            </CardContent>
          </Card>
          <Card className="w-full">
            <CardHeader>
              <CardTitle>Precios</CardTitle>
              <CardDescription>
                Selecciona la duración de las tutorías con tus precios. Si
                seleccionas una duración y el precio queda vacío significa que
                las tutorías que ofreces son gratuitas
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProfilePricingForm
                pricingConfig={JSON.parse(JSON.stringify(pricingConfig))}
              ></ProfilePricingForm>
            </CardContent>
          </Card>
          <Card className="w-full">
            <CardHeader>
              <CardTitle>Modalidad</CardTitle>
              <CardDescription>
                Elige si ofreces tus tutorías online, presenciales o ambas. Los
                estudiantes solo podrán solicitar la modalidad que elijas.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProfileModalityForm
                modalityConfig={
                  userBasicData?.sessionModality ?? DEFAULT_SESSION_MODALITY
                }
              ></ProfileModalityForm>
            </CardContent>
          </Card>
          <Card className="w-full">
            <CardHeader>
              <CardTitle>Asignaturas como tutor</CardTitle>
              <CardDescription>
                Selecciona las asignaturas a las que quieres ser solicitado para
                tutorías
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProfileCoursesForm
                courses={courses}
                coursesConfig={coursesConfig}
              ></ProfileCoursesForm>
            </CardContent>
          </Card>
          <Card className="w-full">
            <CardHeader>
              <CardTitle>Horarios disponibles</CardTitle>
              <CardDescription>
                Activa los días en los que das tutorías y pon desde y hasta qué
                hora.
              </CardDescription>
              <p className="flex items-center gap-2 pt-1.5 text-sm">
                <Clock aria-hidden="true" className="h-4 w-4 shrink-0" />
                {APP_TIME_ZONE_LABEL}
              </p>
            </CardHeader>
            <CardContent>
              <ProfileAvailabilityForm
                initialAvailability={userAvailability}
                pricedDurations={pricingConfig.map((row) => row.duration)}
              ></ProfileAvailabilityForm>
            </CardContent>
          </Card>

          <Card className="w-full">
            <CardHeader>
              <CardTitle>Tus Logros</CardTitle>
              <CardDescription>
                Estos son los logros que has conseguido
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6 max-w-screen-2xl mt-6 justify-center">
                {achievements.map((row, index) => (
                  <AchievementCard
                    {...row}
                    key={index}
                    pathname="/home/myprofile"
                  ></AchievementCard>
                ))}
              </div>
            </CardContent>
          </Card>
          <Card className="w-full">
            <CardHeader>
              <CardTitle>Temas</CardTitle>
              <CardDescription>
                Selecciona un tema para Tuto-U en este dispositivo
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ModeToggle />
            </CardContent>
          </Card>
          <Card className="w-full">
            <CardHeader>
              <CardTitle>Tu cuenta y tus datos</CardTitle>
              <CardDescription>
                Descarga una copia de tus datos o elimina tu cuenta
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" asChild>
                <Link href={ACCOUNT_ROUTE}>Gestionar mi cuenta</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </PageContainer>
    </>
  );
}
