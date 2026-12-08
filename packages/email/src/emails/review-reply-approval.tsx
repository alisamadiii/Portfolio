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

// To the project owner: a new Google review with an AI reply waiting for their
// OK (Google page). Two tones from one template:
// - low  (1 to 3 stars, never posted on their own): reply with care
// - good (4 to 5 stars in Suggest mode, or a 4 when Auto only answers 5s)
// "Approve and post" opens the signed /r/<token> page on the hub (no login),
// where they can edit the reply and post it with one click. Opening the link
// posts nothing. Sent once per review.

export interface ReviewReplyApprovalEmailProps {
  businessName: string;
  reviewerName: string;
  rating: number;
  comment?: string | null;
  draft: string;
  /** Signed no-login page: review + reply + one Post button. */
  approveUrl: string;
  /** The Google page in Client Hub (needs login). */
  hubUrl: string;
  tone: "low" | "good";
}

const stars = (rating: number) => "★".repeat(rating) + "☆".repeat(Math.max(0, 5 - rating));

export default function ReviewReplyApprovalEmail({
  businessName,
  reviewerName,
  rating,
  comment,
  draft,
  approveUrl,
  hubUrl,
  tone,
}: ReviewReplyApprovalEmailProps) {
  const low = tone === "low";
  return (
    <Html>
      <Head />
      <Preview>
        {low
          ? `${reviewerName} left a ${rating}-star review. A careful reply is ready for you to check.`
          : `${reviewerName} left a ${rating}-star review. Your reply is ready to post.`}
      </Preview>
      <Body style={main}>
        <Container style={container}>
          <EmailHeader />

          <Heading style={heading}>
            {low ? `A ${rating}-star review needs a careful reply` : `New ${rating}-star review: your reply is ready`}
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

          <Text style={{ ...label, margin: "0 0 4px" }}>Suggested reply</Text>
          <Section style={{ ...messageBox, margin: "0 0 24px" }}>
            <Text style={{ ...paragraph, margin: 0, whiteSpace: "pre-wrap" }}>{draft}</Text>
          </Section>

          <Text style={paragraph}>
            {low
              ? "Nothing has been posted. Unhappy customers read your answer closely, and so do future ones: check the wording, add a personal touch if you like, then post it."
              : "Nothing has been posted yet. Check it, change anything you like, and post it in one click."}
          </Text>

          <Section style={buttonSection}>
            <Button href={approveUrl} style={button}>
              Approve and post
            </Button>
            <Text style={{ ...mutedText, margin: "12px 0 0", textAlign: "center" }}>
              or{" "}
              <Link href={hubUrl} style={textLink}>
                edit it in Client Hub
              </Link>
            </Text>
          </Section>

          <Text style={mutedText}>
            {low
              ? "Reviews under 4 stars always wait for your OK."
              : "You get this email because replies wait for your OK (Suggest mode)."}{" "}
            Change this in Client Hub under Google › Settings. The approve link works for 14 days.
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
  approveUrl: "https://app.alisamadii.com/r/preview-token",
  hubUrl: "https://app.alisamadii.com/google?f=needs_ok",
  tone: "low",
} satisfies ReviewReplyApprovalEmailProps;
