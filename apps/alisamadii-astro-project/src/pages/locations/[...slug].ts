import type { APIRoute } from "astro";

// Jacksonville only: every old city page (/locations/<any city>) goes to the homepage.
export const prerender = false;

export const GET: APIRoute = ({ redirect }) => redirect("/", 301);
