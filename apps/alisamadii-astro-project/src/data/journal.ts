// Journal entries (one per client build), shared by /journal and the Home "From the journal" section.
// Numbered in launch order (#01 = first client site to go live); `entries` is sorted newest first.
// Photos live in src/assets/journal/<slug>/.
import bunnysPhoto from "../assets/journal/bunnys-donut-shop/cover.jpg";
import jaxPhoto from "../assets/journal/jax-auto-lab/cover.jpg";

export const entries = [
  {
    num: "#01",
    title: "Jax Auto Lab",
    text: "Our first client site to go live. The owner said no at first, then yes to a free preview. Now a new landing page sits next to their Shopify store.",
    tag: "Automotive · Repair & builds",
    tagClass: "bg-jax text-jax-ink",
    date: "Nov 16, 2026",
    photo: jaxPhoto,
    alt: "Ali and Derek, co-founder of Jax Auto Lab, standing by the shop’s tool chest with the new website open on the monitor",
    href: "/journal/jax-auto-lab",
    cta: "Read the story",
    external: false,
    note: "",
  },
  {
    num: "#02",
    title: "Bunny’s Donut Shop",
    text: "A custom site for a family-owned donut shop, built around the Wix ordering they already used. Plus a box builder for half dozens and dozens.",
    tag: "Food · Bakery",
    tagClass: "bg-bunny text-bunny-ink",
    date: "Nov 17, 2026",
    photo: bunnysPhoto,
    alt: "Khai and Ali at Bunny’s Donut Shop with the new website on a laptop",
    href: "/journal/bunnys-donut-shop",
    cta: "Read the story",
    external: false,
    note: "",
  },
].sort((a, b) => b.num.localeCompare(a.num));
