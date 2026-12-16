import { z } from "zod";
import { emailMailboxSchema } from "../../config/email.schema.js";

const common = { notificationId: z.uuid(), locale: z.enum(["en", "tr"]) };
export const emailNotificationSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...common,
    kind: z.literal("CONTACT_ACKNOWLEDGMENT"),
    recipient: emailMailboxSchema,
  }),
  z.strictObject({
    ...common,
    kind: z.literal("APPLICATION_ACKNOWLEDGMENT"),
    recipient: emailMailboxSchema,
  }),
  z.strictObject({ ...common, kind: z.literal("CONTACT_ADMIN_NOTIFICATION") }),
  z.strictObject({ ...common, kind: z.literal("APPLICATION_ADMIN_NOTIFICATION") }),
]);
export type EmailNotification = z.infer<typeof emailNotificationSchema>;
export type EmailKind = EmailNotification["kind"];
type Copy = { subject: string; heading: string; body: string };
const copy: Record<EmailKind, Record<"en" | "tr", Copy>> = {
  CONTACT_ACKNOWLEDGMENT: {
    en: {
      subject: "We received your inquiry",
      heading: "Thank you for contacting us",
      body: "Your inquiry has been received. Our team will review it. This automatic message does not require a reply.",
    },
    tr: {
      subject: "İletişim talebiniz alındı",
      heading: "Bizimle iletişime geçtiğiniz için teşekkür ederiz",
      body: "Talebiniz alındı. Ekibimiz talebinizi değerlendirecektir. Bu otomatik iletiye yanıt vermeniz gerekmez.",
    },
  },
  APPLICATION_ACKNOWLEDGMENT: {
    en: {
      subject: "We received your application",
      heading: "Thank you for applying",
      body: "Your application has been received. This message does not indicate a hiring decision or that your document has passed security checks.",
    },
    tr: {
      subject: "İş başvurunuz alındı",
      heading: "Başvurunuz için teşekkür ederiz",
      body: "Başvurunuz alındı. Bu ileti bir işe alım kararı verildiğini veya belgenizin güvenlik kontrollerini geçtiğini göstermez.",
    },
  },
  CONTACT_ADMIN_NOTIFICATION: {
    en: {
      subject: "New contact inquiry",
      heading: "A new contact inquiry is available",
      body: "Sign in to the administration panel to review the inquiry. Personal information is not included in this email.",
    },
    tr: {
      subject: "Yeni iletişim talebi",
      heading: "Yeni bir iletişim talebi var",
      body: "Talebi incelemek için yönetim panelinde oturum açın. Bu e-postada kişisel bilgi yer almaz.",
    },
  },
  APPLICATION_ADMIN_NOTIFICATION: {
    en: {
      subject: "New job application",
      heading: "A new job application is available",
      body: "Sign in to the administration panel to review the application. Candidate information and CV files are not included in this email.",
    },
    tr: {
      subject: "Yeni iş başvurusu",
      heading: "Yeni bir iş başvurusu var",
      body: "Başvuruyu incelemek için yönetim panelinde oturum açın. Bu e-postada aday bilgileri ve CV dosyaları yer almaz.",
    },
  },
};

export function renderEmail(
  kind: EmailKind,
  locale: "en" | "tr",
): { subject: string; text: string; html: string } {
  // Only fixed, reviewed template text is interpolated. No user content or external assets.
  const value = copy[kind][locale];
  return {
    subject: value.subject,
    text: `${value.heading}\n\n${value.body}`,
    html: `<!doctype html><html lang="${locale}"><body><h1>${value.heading}</h1><p>${value.body}</p></body></html>`,
  };
}
