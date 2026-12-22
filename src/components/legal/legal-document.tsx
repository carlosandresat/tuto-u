import Link from "next/link";
import type { ReactNode } from "react";
import { StartNavbar } from "@/components/start-navbar";
import { PageContainer } from "@/components/page-container";
import { Footer } from "@/components/footer";
import { Card, CardContent } from "@/components/ui/card";
import { LEGAL_CONTACT_EMAIL } from "@/lib/legal";

export interface LegalSection {
  /** Ancla de la sección: el índice enlaza a `#id`. */
  id: string;
  title: string;
  content: ReactNode;
}

interface LegalDocumentProps {
  title: string;
  lastUpdated: string;
  intro: ReactNode;
  sections: LegalSection[];
  /** Enlace al otro documento legal, al pie. */
  related: { href: string; label: string };
}

/** Enlace `mailto:` al correo de contacto legal. */
export function ContactEmailLink() {
  return (
    <a
      href={`mailto:${LEGAL_CONTACT_EMAIL}`}
      className="font-medium text-foreground underline underline-offset-4"
    >
      {LEGAL_CONTACT_EMAIL}
    </a>
  );
}

/** Maqueta compartida de los Términos y la Política de Privacidad. */
export function LegalDocument({ title, lastUpdated, intro, sections, related }: LegalDocumentProps) {
  return (
    <>
      <StartNavbar />
      <PageContainer size="default" className="min-h-screen">
        <div className="w-full max-w-3xl">
          <h1 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight">
            {title}
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Última actualización: {lastUpdated}
          </p>

          <div className="mt-6 space-y-4 leading-7 text-muted-foreground">{intro}</div>

          <Card className="mt-8">
            <CardContent className="pt-6">
              <h2 className="text-sm font-semibold uppercase tracking-wide">Contenido</h2>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
                {sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="text-muted-foreground hover:text-foreground hover:underline underline-offset-4"
                    >
                      {section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>

          {sections.map((section, index) => (
            <section key={section.id} id={section.id} className="mt-10 scroll-mt-32">
              <h2 className="scroll-m-20 text-xl font-semibold tracking-tight">
                {index + 1}. {section.title}
              </h2>
              <div className="mt-3 space-y-4 leading-7 text-muted-foreground [&_li]:pl-1 [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6">
                {section.content}
              </div>
            </section>
          ))}

          <p className="mt-12 border-t pt-6 text-sm text-muted-foreground">
            Consulta también nuestra{" "}
            <Link href={related.href} className="font-medium text-foreground underline underline-offset-4">
              {related.label}
            </Link>
            .
          </p>
        </div>
      </PageContainer>
      <Footer size="default" />
    </>
  );
}
