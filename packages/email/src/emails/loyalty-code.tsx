import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";

import {
  codeBox,
  container,
  EmailFooter,
  EmailHeader,
  heading,
  label,
  main,
  mutedText,
  paragraph,
  subheading,
} from "./components/shared";

interface LoyaltyCodeEmailProps {
  code?: string;
  businessName?: string;
  logoUrl?: string | null;
}

/** A customer asked for their loyalty card back ("Already have a card?"). Sent only on their request. */
export default function LoyaltyCodeEmail({ code, businessName, logoUrl }: LoyaltyCodeEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>{`Your ${businessName} card code`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <EmailHeader logoUrl={logoUrl} />

          <Heading style={heading}>Your card code</Heading>
          <Text style={subheading}>{businessName} loyalty card</Text>

          <Text style={paragraph}>
            Enter this code to open your card again and add it to your phone.
          </Text>

          <Section style={codeBox}>
            <Text style={{ ...label, margin: "0 0 8px" }}>Code</Text>
            <Text style={codeText}>{code}</Text>
            <Text style={{ ...mutedText, margin: 0 }}>Valid for 10 minutes</Text>
          </Section>

          <Text style={mutedText}>
            If you didn&apos;t ask for this code, you can ignore this email.
          </Text>

          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

LoyaltyCodeEmail.PreviewProps = {
  code: "482913",
  businessName: "Salah Barbershop",
  logoUrl: null,
} satisfies LoyaltyCodeEmailProps;

const codeText: React.CSSProperties = {
  color: "#111111",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: "36px",
  fontWeight: 700,
  letterSpacing: "0.15em",
  margin: "0 0 8px",
};
