import { LogoLoader } from "@/components/logo-loader";

// This screen paints before any hub layout (and its HubTheme) has streamed in,
// so it reads the saved theme itself. The class goes on the loader only, never
// on <html>: routes outside the hub trees share this file and must not get .dark.
const themeScript = `(function(){try{var t=localStorage.getItem("theme")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);if(d)document.currentScript.parentElement.classList.add("dark")}catch(e){}})()`;

export default function Loading() {
  return (
    <div>
      <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      {/* bg-surface, not bg-background: --background is resolved on :root and would stay light in here. */}
      <LogoLoader className="bg-surface" />
    </div>
  );
}
