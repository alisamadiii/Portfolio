// Default store skills, prefilled in the Connect dialog and editable per project.
// Plain module: the hub bundles it.

export type StoreKind = "shopify_storefront" | "wix_stores" | "wix_restaurants";

const COMMON = `## Checkout
- The visitor never needs a cart: create_checkout builds the whole order in one go and returns the checkout link.
- Never add to a cart or promise a price you did not get from a tool.
- When the visitor is ready, call create_checkout with every item (productId or exact name, quantity, and the choices below). Then send the Checkout button and summarise the order in one sentence.
- If create_checkout answers with an error, read it to the visitor in plain words and ask for what is missing.
- The Checkout button keeps working: each tap opens a fresh checkout for that order, so the visitor can tap it later too. If they say the checkout looks blank or broken, call create_checkout again with the same items and send the new button.

## store_api (last resort)
Only when the steps above cannot do it. The call runs on our server with the store's own public access.`;

export const storeSkillTemplate = (kind: StoreKind): string => {
  if (kind === "shopify_storefront")
    return `# How buying works here (Shopify)

## Products
- search_products lists what we sell. Each product may have variants (size, colour, finish). Each variant has a variantId.
- Ask for the variant when a product has more than one; offer the choices with show_choices when there are 4 or fewer.

${COMMON}
- Shopify: POST a GraphQL body { query, variables } to the Storefront API (products, collections, cartCreate).`;
  if (kind === "wix_stores")
    return `# How buying works here (Wix Stores)

## Products
- search_products lists the store's products. Products with options (size, colour) have variants, each with a variantId.
- Ask for the option when there is more than one variant.

${COMMON}
- Wix: GET or POST a wixapis.com path, for example POST /stores/v3/products/query or GET /ecom/v1/carts/current.`;
  return `# How ordering works here (Wix Restaurants)

## Menu
- search_products lists the menu items. Some come in sizes (priceVariantId). Some have choices in modifier groups, each with a groupId and modifier ids; the group says how many to pick (for example "pick exactly 12").
- A box or a dozen is the item whose flavour group needs exactly that many picks. Call get_product on it first: the choices line lists every flavour in that group with its id. Only those flavours can go in the box.
- Ask which flavours and how many of each until the picks add up. If the visitor names something that is not in the group (for example a specialty donut sold on its own), say so, list the flavours that are available, and ask again. Never give up and send them to the menu page: keep helping until the box is complete.
- Repeat the final list back, then create_checkout with modifiers: [{ groupId, modifierIds: [one id per donut, repeats allowed] }]. If create_checkout answers with an error about the picks, read it out and fix the picks with the visitor.

## Pickup
- Orders are for pickup; the shop confirms the time. Do not promise delivery.
- create_checkout puts the order on the shop's next pickup slot by itself (right away while the shop is open, otherwise the next opening). If it answers that the shop isn't taking pickup orders right now, say so and offer to save their details for a callback instead.

${COMMON}
- Wix: GET or POST a wixapis.com path, for example GET /restaurants/menus-item/v1/items or GET /ecom/v1/carts/current.`;
};
