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

// Owner app (iOS) sign-in: Better Auth's email OTP, type "sign-in"
// (packages/auth/src/auth.ts). The hub itself signs in with a magic link.

interface SignInCodeProps {
  code?: string;
}

export default function SignInCode({ code: signInCode }: SignInCodeProps) {
  return (
    <Html>
      <Head />
      <Preview>{`${signInCode ?? ""} is your Client Hub sign-in code`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <EmailHeader />

          <Heading style={heading}>Your sign-in code</Heading>
          <Text style={subheading}>Client Hub for iPhone</Text>

          <Text style={paragraph}>
            Enter this code in the app to sign in. It works once.
          </Text>

          <Section style={codeBox}>
            <Text style={{ ...label, margin: "0 0 8px" }}>Sign-in code</Text>
            <Text style={code}>{signInCode}</Text>
            <Text style={{ ...mutedText, margin: 0 }}>
              Valid for 10 minutes
            </Text>
          </Section>

          <Text style={mutedText}>
            If you didn&apos;t try to sign in, ignore this email. Nobody can
            sign in without the code.
          </Text>

          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

SignInCode.PreviewProps = {
  code: "596853",
} satisfies SignInCodeProps;

const code: React.CSSProperties = {
  color: "#111111",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: "36px",
  fontWeight: 700,
  letterSpacing: "0.15em",
  margin: "0 0 8px",
};
