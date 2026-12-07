import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";

import {
  button,
  buttonSection,
  container,
  EmailFooter,
  EmailHeader,
  heading,
  main,
  mutedText,
  paragraph,
  strong,
  subheading,
} from "./components/shared";

interface ClientUpdateReminderProps {
  name?: string | null;
  siteName?: string;
  updateTitle?: string;
  answered?: number;
  total?: number;
  updateUrl?: string;
  logoUrl?: string | null;
}

export default function ClientUpdateReminderEmail({
  name,
  siteName,
  updateTitle,
  answered = 0,
  total = 0,
  updateUrl,
  logoUrl,
}: ClientUpdateReminderProps) {
  const left = Math.max(total - answered, 0);
  return (
    <Html>
      <Head />
      <Preview>{`A few questions about ${siteName} are waiting for you`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <EmailHeader logoUrl={logoUrl} />

          <Heading style={heading}>{updateTitle}</Heading>
          <Text style={subheading}>{siteName}</Text>

          <Text style={paragraph}>
            {name ? `Hi ${name.split(" ")[0]}, a` : "A"} quick reminder: we left you{" "}
            <span style={strong}>&quot;{updateTitle}&quot;</span> in your Client Hub.
            {total > 0 && (
              <>
                {" "}
                {answered > 0
                  ? `You've answered ${answered} of ${total}; ${left} to go.`
                  : `It has ${total} short question${total === 1 ? "" : "s"}.`}
              </>
            )}{" "}
            Your answers help us improve your website and listings. Answer what you can and save; you can
            come back any time.
          </Text>

          <Section style={buttonSection}>
            <Button href={updateUrl} style={button}>
              Open the update
            </Button>
          </Section>

          <Text style={{ ...mutedText, margin: "24px 0 0" }}>
            Questions? Just reply to this email.
          </Text>

          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

ClientUpdateReminderEmail.PreviewProps = {
  name: "Sam Carter",
  siteName: "Example Plumbing",
  updateTitle: "Questions to move you up on Google",
  answered: 0,
  total: 41,
  updateUrl: "https://app.alisamadii.com/p/00000000-0000-0000-0000-000000000000/updates/1",
  logoUrl: null,
} satisfies ClientUpdateReminderProps;
