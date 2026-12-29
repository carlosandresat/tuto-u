import { Mail, Phone } from "lucide-react";
import type { OpenSessionContact } from "@/data/open-sessions";

const linkClass = "min-w-0 break-all underline underline-offset-4";

/** WhatsApp y correo de una persona; los que tenga. */
export function ContactLinks({ contact }: { contact: OpenSessionContact }) {
  return (
    <div className="flex flex-col gap-2">
      {contact.whatsapp && (
        <p className="flex gap-2">
          <Phone className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <a
            href={`https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            <span className="sr-only">WhatsApp de {contact.name}: </span>
            {contact.whatsapp}
          </a>
        </p>
      )}
      {contact.email && (
        <p className="flex gap-2">
          <Mail className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <a href={`mailto:${contact.email}`} className={linkClass}>
            <span className="sr-only">Correo de {contact.name}: </span>
            {contact.email}
          </a>
        </p>
      )}
    </div>
  );
}
