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
  label,
  main,
  messageBox,
  mutedText,
  paragraph,
  subheading,
} from "./components/shared";

// To the project owner: a new review the AI won't answer on its own (low
// rating, or Suggest mode). Sent once per review by the Reviews AI cron.

export interface ReviewReplyApprovalEmailProps {
  businessName: string;
  reviewerName: string;
  rating: number;
  comment?: string | null;
  draft: string;
  /** Hub Reviews AI page. */
  reviewUrl: string;
}

const stars = (rating: number) => "★".repeat(rating) + "☆".repeat(Math.max(0, 5 - rating));

export default function ReviewReplyApprovalEmail({
  businessName,
  reviewerName,
  rating,
  comment,
  draft,
  reviewUrl,
}: ReviewReplyApprovalEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>{`New ${rating}-star review from ${reviewerName}. A reply is ready for you to check.`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <EmailHeader />

          <Heading style={heading}>New {rating}-star Google review</Heading>
          <Text style={subheading}>{businessName}</Text>

          <Text style={{ ...label, margin: "0 0 4px" }}>
            {reviewerName} · {stars(rating)}
          </Text>
          <Section style={{ ...messageBox, margin: "0 0 24px" }}>
            <Text style={{ ...paragraph, margin: 0, whiteSpace: "pre-wrap" }}>
              {comment?.trim() || "No written review, just the rating."}
            </Text>
          </Section>

          <Text style={{ ...label, margin: "0 0 4px" }}>Suggested reply</Text>
          <Section style={{ ...messageBox, margin: "0 0 24px" }}>
            <Text style={{ ...paragraph, margin: 0, whiteSpace: "pre-wrap" }}>{draft}</Text>
          </Section>

          <Text style={paragraph}>
            Nothing has been posted. Open Reviews AI to send this reply as it is, edit it, or skip it.
          </Text>

          <Section style={buttonSection}>
            <Button href={reviewUrl} style={button}>
              Review the reply
            </Button>
          </Section>

          <Text style={mutedText}>
            You get this email for reviews that need your OK. Change which reviews are answered automatically in
            Reviews AI settings.
          </Text>

          <EmailFooter />
        </Container>
      </Body>
    </Html>
  );
}

ReviewReplyApprovalEmail.PreviewProps = {
  businessName: "Jax Auto Lab",
  reviewerName: "Tom Reed",
  rating: 2,
  comment: "Waited over an hour past my appointment time for a simple oil change.",
  draft:
    "Tom, thank you for telling us, and I'm sorry about the wait. That's not the experience we want anyone to have. Please call us at (904) 555-0100 so we can make it right.\n\nThe Jax Auto Lab team",
  reviewUrl: "https://app.alisamadii.com/reviews-ai",
} satisfies ReviewReplyApprovalEmailProps;
