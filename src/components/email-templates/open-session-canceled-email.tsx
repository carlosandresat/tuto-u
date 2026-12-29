import React from "react";
import {
  Body,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

const OpenSessionCanceledEmail = ({
  studentName,
  tutorName,
  courseName,
  sessionDateTime,
  reason,
  canceledBy,
}: {
  studentName: string;
  tutorName: string;
  courseName: string;
  /** Fecha y hora de la tutoría, ya formateada en hora de Ecuador. */
  sessionDateTime: string;
  /** Lo que escribió quien canceló; `null` si no dio un motivo. */
  reason: string | null;
  /** No le cuenta al inscrito que el tutor está suspendido. */
  canceledBy: "tutor" | "admin";
}) => (
  <Html lang="es">
    <Head />
    <Preview>Se canceló la tutoría abierta de {courseName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={title}>
          Se canceló la tutoría abierta de <strong>{courseName}</strong>.
        </Text>
        <Section style={section}>
          <Text style={text}>
            Hola <strong>{studentName}</strong>.
          </Text>
          <Text style={text}>
            {canceledBy === "tutor" ? (
              <>
                <strong>{tutorName}</strong> canceló la tutoría abierta a la que te uniste
              </>
            ) : (
              <>
                El equipo de Tuto-U canceló la tutoría abierta de <strong>{tutorName}</strong> a la
                que te uniste
              </>
            )}
            , programada para el <strong>{sessionDateTime}</strong> (hora de Ecuador).
          </Text>
          {reason ? (
            <Text style={text}>
              <strong>Motivo:</strong> {reason}
            </Text>
          ) : null}
          <Text style={text}>
            Si la agregaste a tu calendario, recuerda borrar el evento.
          </Text>
        </Section>
        <div style={buttonContainer}>
          <Link style={button} href="https://tutou.app/home/open-sessions">
            Buscar otra tutoría abierta
          </Link>
        </div>
        <Text style={footer}>Tuto-U</Text>
      </Container>
    </Body>
  </Html>
);

export default OpenSessionCanceledEmail;

const main = {
  backgroundColor: "#ffffff",
  color: "#24292e",
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif,"Apple Color Emoji","Segoe UI Emoji"',
};

const container = {
  maxWidth: "480px",
  margin: "0 auto",
  padding: "20px 0 48px",
};

const title = {
  fontSize: "24px",
  lineHeight: 1.25,
  textAlign: "center" as const,
};

const section = {
  padding: "24px",
  border: "solid 1px #dedede",
  borderRadius: "5px",
  textAlign: "center" as const,
};

const text = {
  margin: "0 0 10px 0",
  textAlign: "left" as const,
};

const buttonContainer = {
  textAlign: "center" as const,
  marginTop: "40px",
};

const button = {
  fontSize: "14px",
  backgroundColor: "#007bff",
  color: "#fff",
  lineHeight: 1.5,
  borderRadius: "0.5em",
  padding: "12px 24px",
  textDecoration: "none",
};

const footer = {
  color: "#6a737d",
  fontSize: "12px",
  textAlign: "center" as const,
  marginTop: "60px",
};
