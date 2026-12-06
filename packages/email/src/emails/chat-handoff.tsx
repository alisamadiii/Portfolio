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
  Details,
  EmailFooter,
  EmailHeader,
  heading,
  main,
  subheading,
} from "./components/shared";

// The website AI chat asked for a person (hub AI chat › Conversations).

export interface ChatHandoffEmailProps {
  siteName: string;
  visitorName: string | null;
  reason: string;
  /** The last few lines of the chat, oldest first: ["Visitor", "text"]. */
  transcript: [string, string][];
  conversationUrl: string;
  logoUrl?: string | null;
}

export default function ChatHandoffEmail({
  siteName,
  visitorName,
  reason,
  transcript,
  conversationUrl,
  logoUrl,
}: ChatHandoffEmailProps) {
  const who = visitorName ?? "A website visitor";
  return (
    <Html>
      <Head />
      <Preview>{`${who} wants to talk to a person on ${siteName}`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <EmailHeader logoUrl={logoUrl} />
          <Heading style={heading}>{who} is waiting in your website chat</Heading>
          <Text style={subheading}>
            The assistant handed the chat to you. Reason: {reason}
          </Text>
          <Details rows={transcript.map(([label, value]) => ({ label, value }))} />
          <Section style={buttonSection}>
            <Button href={conversationUrl} style={button}>
              Reply in Hub
            </Button>
          </Section>
          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

ChatHandoffEmail.PreviewProps = {
  siteName: "jaxautorepairlab.com",
  visitorName: "Maria Gonzalez",
  reason: "asked for a person about a warranty claim",
  transcript: [
    ["Visitor", "Can I talk to someone about my warranty?"],
    ["Assistant", "Of course. I've let the team know and someone will join in a moment."],
  ],
  conversationUrl: "https://app.alisamadii.com/p/00000000-0000-0000-0000-000000000000/ai-chat?tab=conversations",
  logoUrl: "https://cdn.alisamadii.com/company/business-logo-soft-rounded.png",
} satisfies ChatHandoffEmailProps;
