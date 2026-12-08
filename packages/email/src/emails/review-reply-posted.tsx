import { Body, Button, Container, Head, Heading, Html, Link, Preview, Section, Text } from "@react-email/components";

import {
  button,
  buttonSection,
  container,
  EmailFooter,
  EmailHeader,
  heading,
  label,
  main,
  messageBox,
  mutedText,
  paragraph,
  subheading,
  textLink,
} from "./components/shared";

// To the project owner: the AI answered a good review on its own (Google page,
// Auto mode: 4 to 5 stars after the wait). Shows the review and the reply now
// live on Google. Sent once per review, when email_on_auto_reply is on.

export interface ReviewReplyPostedEmailProps {
  businessName: string;
  reviewerName: string;
  rating: number;
  comment?: string | null;
  reply: string;
  /** The listing on Google Maps (null when unknown). */
  mapsUrl?: string | null;
  /** The Google page in Client Hub (edit or delete the reply). */
  hubUrl: string;
}

const stars = (rating: number) => "★".repeat(rating) + "☆".repeat(Math.max(0, 5 - rating));

export default function ReviewReplyPostedEmail({
  businessName,
  reviewerName,
  rating,
  comment,
  reply,
  mapsUrl,
  hubUrl,
}: ReviewReplyPostedEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>{`${reviewerName} left a ${rating}-star review and we replied for you.`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <EmailHeader />

          <Heading style={heading}>
            We replied to {reviewerName}&apos;s {rating}-star review
          </Heading>
          <Text style={subheading}>{businessName}</Text>

          <Text style={{ ...label, margin: "0 0 4px" }}>
            {reviewerName} · {stars(rating)}
          </Text>
          <Section style={{ ...messageBox, margin: "0 0 24px" }}>
            <Text style={{ ...paragraph, margin: 0, whiteSpace: "pre-wrap" }}>
              {comment?.trim() || "No written review, just the rating."}
            </Text>
          </Section>

          <Text style={{ ...label, margin: "0 0 4px" }}>Reply posted on Google</Text>
          <Section style={{ ...messageBox, margin: "0 0 24px" }}>
            <Text style={{ ...paragraph, margin: 0, whiteSpace: "pre-wrap" }}>{reply}</Text>
          </Section>

          <Section style={buttonSection}>
            <Button href={mapsUrl || hubUrl} style={button}>
              {mapsUrl ? "See it on Google" : "Open in Client Hub"}
            </Button>
            <Text style={{ ...mutedText, margin: "12px 0 0", textAlign: "center" }}>
              <Link href={hubUrl} style={textLink}>
                Edit or delete the reply in Client Hub
              </Link>
            </Text>
          </Section>

          <Text style={mutedText}>
            The AI answers good reviews on its own (Auto mode) and lower ones wait for your OK. Turn these emails off in
            Client Hub under Google › Settings.
          </Text>

          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

ReviewReplyPostedEmail.PreviewProps = {
  businessName: "Jax Auto Lab",
  reviewerName: "Trixie Hughes",
  rating: 5,
  comment: "Knowledgable, trustworthy, and gets the job done. Great customer and car service!",
  reply: "Thank you, Trixie! We're glad the team took good care of you and your car. See you next time.\n\nThe Jax Auto Lab team",
  mapsUrl: "https://maps.google.com/?cid=12061268893296492951",
  hubUrl: "https://app.alisamadii.com/google?f=replied",
} satisfies ReviewReplyPostedEmailProps;
