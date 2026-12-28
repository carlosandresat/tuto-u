import React from "react";
import { Body, Container, Head, Html, Link, Preview, Text } from "@react-email/components";

/** Aviso a los administradores. No lleva el texto del reporte ni quién lo hizo. */
const NewReportEmail = ({ reportsUrl }: { reportsUrl: string }) => (
  <Html lang="es">
    <Head />
    <Preview>Hay un reporte por revisar en Tuto-U</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={title}>Llegó un reporte nuevo</Text>
        <Text>
          Alguien reportó una tutoría. El detalle y los contactos están en el panel de
          administración.
        </Text>
        <Link style={button} href={reportsUrl}>
          Revisar reportes
        </Link>
      </Container>
    </Body>
  </Html>
);

export default NewReportEmail;

const main = {
  backgroundColor: "#ffffff",
  color: "#24292e",
  fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif',
};

const container = { maxWidth: "480px", margin: "0 auto", padding: "20px 0 48px" };

const title = { fontSize: "24px", lineHeight: 1.25 };

const button = {
  display: "inline-block",
  marginTop: "16px",
  fontSize: "14px",
  backgroundColor: "#007bff",
  color: "#fff",
  borderRadius: "0.5em",
  padding: "12px 24px",
  textDecoration: "none",
};
