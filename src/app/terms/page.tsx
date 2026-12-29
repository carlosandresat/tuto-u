import type { Metadata } from "next";
import Link from "next/link";
import { ContactEmailLink, LegalDocument, type LegalSection } from "@/components/legal/legal-document";
import {
  LEGAL_CONTROLLER_DESCRIPTION,
  LEGAL_CONTROLLER_NAME,
  TERMS_LAST_UPDATED,
} from "@/lib/legal";
import { RATING_PROMPT_DAYS } from "@/lib/booking-rules";
import {
  JOIN_DEADLINE_HOURS,
  JOIN_LIMIT,
  JOIN_LIMIT_WINDOW_HOURS,
  MAX_CAPACITY,
  MAX_PUBLISH_DAYS,
  MIN_CAPACITY,
  MIN_PUBLISH_HOURS,
} from "@/lib/open-session-rules";
import { ACCOUNT_ROUTE } from "@/routes";

export const metadata: Metadata = {
  title: "Términos y Condiciones | Tuto-U",
  description: "Las reglas para usar Tuto-U, la plataforma de tutorías entre estudiantes.",
};

// Si cambias una regla de la plataforma que se describe aquí (requisitos de
// registro, pagos, reportes), actualiza esta página y TERMS_LAST_UPDATED
// (src/lib/legal.ts). Si el
// cambio es de fondo, cambia también TERMS_VERSION.
const sections: LegalSection[] = [
  {
    id: "que-es",
    title: "Qué es Tuto-U",
    content: (
      <>
        <p>
          Tuto-U es una plataforma que conecta a estudiantes que buscan apoyo académico con estudiantes que ofrecen
          tutorías. Permite ver tutores, sus cursos, horarios y tarifas, solicitar tutorías individuales, unirse a
          tutorías abiertas, calificarlas y reportarlas.
        </p>
        <p>
          La opera <strong>{LEGAL_CONTROLLER_NAME}</strong>, {LEGAL_CONTROLLER_DESCRIPTION}. Tuto-U es un proyecto
          independiente: no es un servicio oficial de la Universidad Yachay Tech, salvo que se indique expresamente lo
          contrario.
        </p>
        <p>Usar Tuto-U es gratuito para estudiantes y tutores.</p>
      </>
    ),
  },
  {
    id: "aceptacion",
    title: "Aceptación",
    content: (
      <p>
        Al crear una cuenta o usar Tuto-U aceptas estos términos y nuestra Política de Privacidad. Si no estás de
        acuerdo, no uses la plataforma.
      </p>
    ),
  },
  {
    id: "cuenta",
    title: "Tu cuenta",
    content: (
      <ul>
        <li>
          Para registrarte necesitas un correo institucional activo de Yachay Tech (@yachaytech.edu.ec) y verificarlo.
        </li>
        <li>Cada persona puede tener una sola cuenta, y los datos que registres deben ser verdaderos.</li>
        <li>
          Eres responsable de mantener tu contraseña en secreto y de lo que se haga con tu cuenta. Si crees que
          alguien más entró, cambia tu contraseña: eso cierra las sesiones abiertas.
        </li>
        <li>Si eres menor de 18 años, necesitas la autorización de tu representante legal.</li>
      </ul>
    ),
  },
  {
    id: "tutores",
    title: "Si das tutorías",
    content: (
      <ul>
        <li>Declara solo cursos que domines, y horarios en los que realmente puedas atender.</li>
        <li>
          Las tarifas que publicas las fijas tú. Los mentores designados para un periodo dictan gratis los cursos de
          nivelación.
        </li>
        <li>
          Al aceptar una solicitud o publicar una tutoría abierta te comprometes a asistir. Si no puedes, cancela con
          la mayor anticipación posible.
        </li>
        <li>Eres el único responsable del contenido y de la calidad de las tutorías que das.</li>
      </ul>
    ),
  },
  {
    id: "estudiantes",
    title: "Si solicitas tutorías",
    content: (
      <ul>
        <li>
          Solicita una tutoría o únete a una abierta solo si tienes intención de asistir, y cancela o sal a tiempo si
          ya no puedes.
        </li>
        <li>
          Respeta el tiempo de tu tutor y el precio que aceptaste al hacer la solicitud o al unirte.
        </li>
      </ul>
    ),
  },
  {
    id: "abiertas",
    title: "Tutorías abiertas",
    content: (
      <>
        <p>En una tutoría abierta, un tutor publica una sesión y varias personas se unen.</p>
        <ul>
          <li>
            <strong>Publicar.</strong> El tutor elige un curso de los que da, el tema, la hora, el cupo (de{" "}
            {MIN_CAPACITY} a {MAX_CAPACITY} personas) y el precio, y la publica entre {MIN_PUBLISH_HOURS} horas y{" "}
            {MAX_PUBLISH_DAYS} días antes del inicio.
          </li>
          <li>
            <strong>Precio.</strong> Es <strong>por persona</strong>: cada inscrito paga el precio publicado, sin
            importar cuántos se unan.
          </li>
          <li>
            <strong>Lugar.</strong> Si es presencial, el tutor debe elegir un lugar con aforo suficiente para todo el
            cupo y que pueda usar a esa hora. Tuto-U no reserva espacios ni comprueba su aforo.
          </li>
          <li>
            <strong>Unirte.</strong> Entras al instante, sin aprobación del tutor, mientras queden cupos y hasta{" "}
            {JOIN_DEADLINE_HOURS} horas antes del inicio. Tú y el tutor verán el contacto del otro. Puedes unirte a{" "}
            {JOIN_LIMIT} tutorías abiertas cada {JOIN_LIMIT_WINDOW_HOURS} horas, contando las que dejaste.
          </li>
          <li>
            <strong>Salir.</strong> Puedes salir hasta la hora de inicio, sin penalización. Si sales cuando la
            inscripción ya cerró, no podrás volver a unirte.
          </li>
          <li>
            <strong>Cancelar.</strong> El tutor puede cancelarla hasta la hora de inicio y no se puede deshacer. Si
            suspendemos su cuenta, podemos cancelarla nosotros. En ambos casos avisamos por correo a los inscritos.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "pagos",
    title: "Pagos",
    content: (
      <>
        <p>
          <strong>Tuto-U no procesa pagos ni cobra comisiones.</strong> Cuando una tutoría tiene precio, el pago se
          acuerda y se hace directamente entre el estudiante y el tutor, fuera de la plataforma.
        </p>
        <p>
          Tuto-U no es parte de ese acuerdo: no garantiza el pago, no gestiona reembolsos y no media en disputas
          económicas. Cada tutor es responsable de las obligaciones que le correspondan por lo que cobra.
        </p>
      </>
    ),
  },
  {
    id: "integridad",
    title: "Integridad académica",
    content: (
      <>
        <p>
          Las tutorías sirven para aprender. Está prohibido usar Tuto-U para que otra persona haga por ti tareas,
          proyectos, exámenes o cualquier trabajo evaluado, o para ofrecer ese tipo de servicio.
        </p>
        <p>Respeta además las normas de integridad académica de tu universidad.</p>
      </>
    ),
  },
  {
    id: "conducta",
    title: "Conducta",
    content: (
      <>
        <p>No está permitido:</p>
        <ul>
          <li>acosar, amenazar, discriminar o faltar el respeto a otras personas;</li>
          <li>hacerte pasar por otra persona o crear cuentas falsas;</li>
          <li>
            usar el correo o el WhatsApp de otra persona para algo distinto de coordinar la tutoría, o compartirlos;
          </li>
          <li>publicar contenido falso, ofensivo o que infrinja derechos de terceros;</li>
          <li>
            intentar acceder a datos o funciones que no te corresponden, vulnerar la seguridad de la plataforma o
            extraer su información de forma automatizada.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "presencial",
    title: "Sesiones presenciales y en línea",
    content: (
      <p>
        Tuto-U solo facilita el contacto: no supervisa las sesiones. Para las presenciales, te recomendamos reunirte
        en espacios públicos del campus. Para las en línea, usa enlaces de plataformas de videollamada confiables.
      </p>
    ),
  },
  {
    id: "calificaciones",
    title: "Calificaciones y reportes",
    content: (
      <ul>
        <li>
          Puedes calificar una tutoría desde que termina, y reportarla desde que empieza. Ambas opciones se cierran{" "}
          {RATING_PROMPT_DAYS} días después del inicio, y cada una se puede usar una sola vez por tutoría. En una
          abierta, el tutor puede calificar o reportar a cada inscrito por separado.
        </li>
        <li>Califica con honestidad y según la sesión que realmente tuviste.</li>
        <li>
          Si algo salió mal, reporta la sesión. Los administradores de Tuto-U revisan los reportes y, para hacerlo,
          pueden ver los datos de contacto de ambas partes. Te avisaremos por correo cuando cerremos el tuyo, sin
          contarte el resultado.
        </li>
        <li>
          Puedes reportar una tutoría que ya calificaste, y tu calificación se conserva. En cambio, después de
          reportarla ya no podrás calificarla, aunque el reporte resulte infundado.
        </li>
        <li>
          Una tutoría reportada deja de contar en los promedios públicos y para los logros, salvo que los
          administradores declaren infundado el reporte. En una abierta, esto afecta solo a la inscripción reportada.
        </li>
        <li>
          Si reportas una tutoría individual que no calificaste, guardamos un 0 como tu calificación. Ese 0 no cuenta
          en los promedios, y se borra si el reporte se declara infundado.
        </li>
      </ul>
    ),
  },
  {
    id: "suspension",
    title: "Suspensión y eliminación de cuentas",
    content: (
      <>
        <p>
          Podemos suspender o eliminar una cuenta que incumpla estos términos, en especial ante acoso, fraude o faltas
          a la integridad académica.
        </p>
        <p>Una suspensión puede tener fecha final o durar hasta que la levantemos. Mientras dure:</p>
        <ul>
          <li>no puedes iniciar sesión: al intentarlo verás el motivo y, si la tiene, la fecha final;</li>
          <li>
            tu perfil no se muestra, nadie puede solicitarte tutorías y nadie más puede unirse a las abiertas que
            publicaste;
          </li>
          <li>
            tus tutorías no se cancelan solas: no podrás verlas ni cancelarlas, pero la otra persona sí puede cancelar
            una individual o salir de una abierta, y nosotros podemos cancelar las abiertas que publicaste.
          </li>
        </ul>
        <p>
          Si crees que nos equivocamos, escríbenos a <ContactEmailLink />.
        </p>
        <p>
          Puedes eliminar tu cuenta cuando quieras desde{" "}
          <Link href={ACCOUNT_ROUTE} className="underline underline-offset-4">
            Tu cuenta y tus datos
          </Link>
          . Tus tutorías pendientes se cancelan, también las abiertas que publicaste, y sales de aquellas a las que te
          uniste.
        </p>
      </>
    ),
  },
  {
    id: "propiedad",
    title: "Propiedad intelectual",
    content: (
      <p>
        El software, el diseño, el nombre y el logo de Tuto-U pertenecen a su titular. El contenido que publicas, como
        tu descripción o tus comentarios, sigue siendo tuyo; nos autorizas a mostrarlo en la plataforma mientras tu
        cuenta exista.
      </p>
    ),
  },
  {
    id: "responsabilidad",
    title: "Disponibilidad y responsabilidad",
    content: (
      <>
        <p>
          Ofrecemos Tuto-U tal como está y hacemos lo posible por que funcione bien, pero no podemos garantizar que
          esté siempre disponible ni libre de errores. Podemos cambiar, pausar o retirar funciones.
        </p>
        <p>
          En la medida en que la ley lo permita, Tuto-U no responde por lo que ocurra en las tutorías ni por los
          acuerdos entre usuarios, incluida la calidad de una sesión, los pagos o la conducta de otras personas.
        </p>
      </>
    ),
  },
  {
    id: "cambios",
    title: "Cambios a estos términos",
    content: (
      <p>
        Si cambiamos estos términos, actualizaremos la fecha de arriba. Si el cambio es importante, te avisaremos por
        correo o con un aviso en la plataforma. Seguir usando Tuto-U después de un cambio implica que lo aceptas.
      </p>
    ),
  },
  {
    id: "ley",
    title: "Ley aplicable y contacto",
    content: (
      <p>
        Estos términos se rigen por las leyes de la República del Ecuador. Para cualquier duda o reclamo, escríbenos
        a <ContactEmailLink />.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalDocument
      title="Términos y Condiciones"
      lastUpdated={TERMS_LAST_UPDATED}
      intro={
        <p>
          Estos términos son las reglas para usar Tuto-U. Léelos con calma: al crear una cuenta o usar la plataforma
          los aceptas.
        </p>
      }
      sections={sections}
      related={{ href: "/privacy", label: "Política de Privacidad" }}
    />
  );
}
