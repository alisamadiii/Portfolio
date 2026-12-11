# Business profile assets

Files for Google Business Profile, Apple Business Connect, Bing Places and social page headers. Made 2026-12-11.

## covers/
- `agency-cover-google-2120x1192.jpg`: Google Business Profile cover (16:9, inside Google's 2120×1192 max).
- `agency-cover-2400x1350.jpg`: same design at full size for LinkedIn, Facebook, X headers. Apple may reject it (their photo rules ban added text and graphics).
- `agency-cover-master-2400x1350.png`: lossless master.
- `apple-cover-jax-auto-lab-2400x1350.jpg`: Apple-safe cover, a real photo with no text. Drag the crop frame up slightly in Apple's tool so the hair clears the 2.5:1 Maps band.
- `google-cover-jax-auto-lab-2120x1192.jpg`, `google-photo-bunnys-2120x1192.jpg`: real photos for the Google photo gallery.

## cover-source/
`cover.html` is the designed cover. Open it in a browser at 2400×1350 and screenshot to re-export after a copy change. Screenshots come from `apps/alisamadii-astro-project/src/assets/work/`.

## logo/
`ali-samadi-agency-logo-2048.{jpg,png}`: flat sRGB, no alpha, from `public/icon-512.png`. Apple needs 1024 to 4864 px square; the extra room survives their crop step. Apple's uploader returned `metadata/business_connect/source: null` on 2026-12-11, an Apple-side error unrelated to the file; retry after org verification is approved.

## intro-video/
- `introduction-ali-samadi-agency.mp4`: 45 s, H.264 540×960, the site bubble's full video.
- `introduction-ali-samadi-agency-preview.mp4`: 8 s muted loop for the bubble.
- `introduction-ali-samadi-agency-poster-2.jpg`: poster.

Large originals are on R2 (`alisamadiillc/marketing/`, served at `https://cdn.alisamadii.com/marketing/`), not in git:
- `introduction-ali-samadi-agency-original-hevc.mp4`: untouched 45 s HEVC original (64 MB).
- `introduction-ali-samadi-agency-30s-1080p.mp4`: 30 s 1080×1920 H.264 cut for Google Business Profile → Photos → Video (24 MB).

## blog-keywords-2026-12.csv
Blog keyword research (Google US monthly volumes via DataForSEO Labs, 790 relevant keywords, grouped by topic).
