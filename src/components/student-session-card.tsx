"use client";

import { AvatarImage, AvatarFallback, Avatar } from "@/components/ui/avatar";
import {
  CardTitle,
  CardDescription,
  CardHeader,
  CardContent,
  CardFooter,
  Card,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, capitalizeMonth } from "@/lib/utils";
import { formatAppClock, formatAppDate } from "@/lib/app-time";
import { getDisplayStatus, getSessionStatusLabel } from "@/lib/session-status";

import Link from "next/link";
import {
  Calendar,
  Clock1,
  MapPin,
  Video,
  CalendarPlus,
  LibraryBig,
  Hourglass,
  Banknote,
  Mail,
  Star,
  Phone,
} from "lucide-react";
import { CancelDialog } from "./cancel-dialog";
import { RateDialog } from "@/components/rate-dialog";
import { useState } from "react";
import { ReportSessionDialog } from "@/components/report-session-dialog";

export function StudentSessionCard({
  sessionId,
  tutorInitials,
  status,
  tutorFullname,
  tutorEmail,
  tutorWhatsapp,
  courseId,
  sessionCourse,
  place,
  online,
  meetingUrl,
  topic,
  duration,
  price,
  rawDateTime,
  rate,
}: {
  sessionId: number;
  tutorInitials: string;
  tutorEmail: string;
  tutorWhatsapp: string | null;
  status: string;
  tutorFullname: string;
  courseId: number;
  sessionCourse: string;
  place: string;
  online: boolean;
  meetingUrl: string | null;
  duration: number;
  price: number;
  topic: string;
  rawDateTime: Date;
  rate: number | null;
}) {
  const [statusState, setStatusState] = useState(status);
  const displayStatus = getDisplayStatus(statusState, rawDateTime);

  return (
    <Card>
      <CardHeader>
        <Badge
          className={cn(
            "bg-green-500 w-fit mb-2",
            displayStatus === "unanswered"
              ? "bg-muted text-muted-foreground hover:bg-muted"
              : statusState === "accepted"
              ? "bg-green-500"
              : statusState === "requested"
              ? "bg-yellow-500"
              : statusState === "canceled" || statusState === "rejected"
              ? "bg-destructive dark:text-foreground hover:dark:text-background"
              : ""
          )}
        >
          {getSessionStatusLabel(displayStatus)}
        </Badge>

        <div className="flex items-center space-x-2">
          <Avatar>
            <AvatarImage
              src={`/photos/${tutorEmail.split("@")[0]}.jpg`}
              className=" object-cover"
            />
            <AvatarFallback>{tutorInitials}</AvatarFallback>
          </Avatar>
          <CardTitle className="rounded-md bg-background/40">
            {tutorFullname}
          </CardTitle>
        </div>
        <CardDescription className="text-base text-foreground backdrop-blur-sm rounded-md px-2 bg-background/40">
          {sessionCourse}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 py-2 rounded-md bg-background/40 mb-2">
        <div className="flex space-x-2">
          <Calendar />
          <p>
            {capitalizeMonth(
              formatAppDate(rawDateTime)
            )}
          </p>
        </div>
        <div className="flex space-x-2">
          <Clock1 />
          <p>
            {" "}
            {formatAppClock(rawDateTime)}
          </p>
        </div>
        <div className="flex space-x-2">
          <MapPin />
          <p>{online ? "Online" : place}</p>
        </div>
        {online && meetingUrl && (
          <div className="flex space-x-2">
            <Video />
            <a
              href={meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all hover:border-b border-foreground"
            >
              Unirse a la videollamada
            </a>
          </div>
        )}
        {statusState === "accepted" && rawDateTime > new Date() && (
          <div className="flex space-x-2">
            <CalendarPlus />
            <a
              href={`/home/sessions/${sessionId}/calendar`}
              download
              className="hover:border-b border-foreground"
            >
              Agregar a mi calendario
            </a>
          </div>
        )}
        <div className="flex space-x-2">
          <LibraryBig />
          <p>{topic}</p>
        </div>
        <div className="flex space-x-2">
          <Hourglass />
          <p>{duration === 30 ? "30 min" : `${duration / 60}h`.replace(".0", "")}</p>
        </div>
        <div className="flex space-x-2">
          <Banknote /> <p>{price != 0 ? `$${price.toFixed(2)}` : "Gratuita"}</p>
        </div>
        <div className="flex space-x-2 w-full">
          {tutorWhatsapp ? (
            <>
              <Phone />
              <p className="break-all">
                <a
                  href={`https://wa.me/${tutorWhatsapp.substring(1)}`}
                  target="_blank"
                  className=" hover:border-b border-foreground"
                >
                  {tutorWhatsapp}
                </a>
              </p>
            </>
          ) : tutorEmail ? (
            <>
              <Mail />
              <p className="break-all">
                <a
                  href={`mailto:${tutorEmail}`}
                  className=" hover:border-b border-foreground"
                >
                  {tutorEmail}
                </a>
              </p>
            </>
          ) :null }
        </div>
      </CardContent>
      <CardFooter className="flex justify-between items-center space-x-2">
        {statusState === "accepted" && rawDateTime > new Date() ? (
          <>
            <CancelDialog
            setState={setStatusState}
            sessionId={sessionId}
          />
          </>
        ) : statusState === "accepted" &&
          rawDateTime < new Date() &&
          rate === null ? (
          <>
            <ReportSessionDialog
              buttonText="Reportar"
              sessionId={sessionId}
            />
            <RateDialog
              buttonText="Calificar"
              role="student"
              sessionId={sessionId}
            ></RateDialog>
          </>
        ) : statusState === "accepted" &&
          rawDateTime < new Date() &&
          rate !== null ? (
          <div className="flex gap-2">
            <p>{rate}</p> <Star className="h-6 w-6 fill-yellow-200" />
          </div>
        ) : displayStatus === "unanswered" ? (
          <Button asChild className="w-full">
            <Link href={`/request?course=${courseId}`}>Buscar otro tutor</Link>
          </Button>
        ) : statusState === "requested" ? (
          <CancelDialog
            setState={setStatusState}
            sessionId={sessionId}
          />
        ) : statusState === "canceled" ? null : null}
      </CardFooter>
    </Card>
  );
}
