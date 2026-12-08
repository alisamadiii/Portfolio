import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

import { onAccent, rewardInSentence } from "@workspace/trpc/lib/loyalty/shared";

// The counter poster (US Letter): business name, the reward, a big QR to the
// hosted sign-up page. Rendered in the browser with @react-pdf (loaded only
// when Download is clicked).

export type PosterProps = {
  businessName: string;
  heading: string;
  reward: string;
  stamps: number;
  accent: string;
  cardColor: string;
  qrDataUrl: string;
  logoUrl: string | null;
  url: string;
  googleWallet: boolean;
};

export function LoyaltyPoster(p: PosterProps) {
  const fg = onAccent(p.cardColor);
  const s = StyleSheet.create({
    page: { backgroundColor: p.cardColor, color: fg, padding: 56, fontFamily: "Helvetica", alignItems: "center" },
    logo: { height: 64, maxWidth: 220, objectFit: "contain", marginBottom: 28 },
    name: { fontSize: 18, fontFamily: "Helvetica-Bold", marginBottom: 28, opacity: 0.85 },
    heading: { fontSize: 40, fontFamily: "Helvetica-Bold", textAlign: "center", lineHeight: 1.15, marginBottom: 14 },
    sub: { fontSize: 18, textAlign: "center", lineHeight: 1.4, marginBottom: 36, maxWidth: 420, opacity: 0.9 },
    qrBox: { backgroundColor: "#FFFFFF", padding: 22, borderRadius: 18 },
    qr: { width: 250, height: 250 },
    scan: { marginTop: 26, backgroundColor: p.accent, color: onAccent(p.accent), fontSize: 18, fontFamily: "Helvetica-Bold", paddingVertical: 12, paddingHorizontal: 26, borderRadius: 8 },
    note: { marginTop: 22, fontSize: 12, opacity: 0.75, textAlign: "center" },
    url: { position: "absolute", bottom: 36, fontSize: 10, opacity: 0.6 },
  });
  return (
    <Document title={`${p.businessName} loyalty card poster`}>
      <Page size="LETTER" style={s.page}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
        {p.logoUrl ? <Image src={p.logoUrl} style={s.logo} /> : <Text style={s.name}>{p.businessName}</Text>}
        <Text style={s.heading}>{p.heading}</Text>
        <Text style={s.sub}>
          Collect {p.stamps} stamps and get {rewardInSentence(p.reward)}.
        </Text>
        <View style={s.qrBox}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
          <Image src={p.qrDataUrl} style={s.qr} />
        </View>
        <Text style={s.scan}>Scan to get your card</Text>
        <Text style={s.note}>{p.googleWallet ? "No app needed. Your card goes in Apple Wallet or Google Wallet." : "No app needed. Your card goes in Apple Wallet or stays on your phone."}</Text>
        <Text style={s.url}>{p.url}</Text>
      </Page>
    </Document>
  );
}
