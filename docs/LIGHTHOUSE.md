# Lighthouse Mobile Audit

Measured on **2026-12-21** against the live AWS Lambda deployment with Lighthouse 13.9.1 (mobile form factor, simulated throttling, `/usr/bin/chromium --headless=new`). Both pages were warmed with a request first; each was run twice back-to-back.

| Page | Run | Performance | Accessibility | Best Practices | SEO | LCP | TBT | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/` | 1 | **96** | **100** | **100** | **100** | 1.2 s | 220 ms | 0 |
| `/` | 2 | **90** | **100** | **100** | **100** | 1.1 s | 400 ms | 0 |
| `/analyze` | 1 | **89** | **100** | **100** | **100** | 1.0 s | 450 ms | 0 |
| `/analyze` | 2 | **89** | **100** | **100** | **100** | 1.0 s | 440 ms | 0 |

Targets: Performance ≥ 85, Accessibility ≥ 90, Best Practices ≥ 90. All runs clear them; landing performance ranged 86–96 across the day under CPU contention on the test machine.

Live URL audited: `https://v5pw54av6mp3wrlxbxw4digxxe0qmztv.lambda-url.ap-south-1.on.aws/`

## Reproduce

```bash
CHROME_PATH=/usr/bin/chromium npx -y lighthouse@13.9.1 \
  "https://v5pw54av6mp3wrlxbxw4digxxe0qmztv.lambda-url.ap-south-1.on.aws/" \
  --only-categories=performance,accessibility,best-practices,seo \
  --form-factor=mobile --screenEmulation.mobile=true \
  --chrome-flags='--headless=new --no-sandbox --disable-gpu --disable-dev-shm-usage'
```

Replace the URL with `/analyze` for the second page.

## What was fixed after the first audit

- **Contrast (A11y 96 → 100):** the "01/02/03" step numbers on the landing page used `text-muted/70` (3.29:1 on white). Changed to full `text-muted` (5.9:1).
- **Hydration race:** interactive controls wait for the persisted Zustand draft to rehydrate before enabling, so a tap before hydration cannot submit the form natively.
- **Dev-only noise:** `devIndicators: false` removes the Next.js dev badge from screenshots and recordings. It is not present in production either way.

## Remaining opportunities

- React/Next hydration ships about 145 KiB of compressed JavaScript even on the statically prerendered landing page. TBT (220–450 ms) is dominated by framework script evaluation; there is no heavy client component on `/`.
- The main thread is mostly React hydration and style/layout. Removing the framework runtime would mean moving the landing page out of Next.js, which is not worth losing typed metadata/OG routes for a 3–4 point ceiling.
- `modern-http-insight` flags the Lambda Function URL's HTTP/1.1 edge for some resources; putting CloudFront in front would likely recover a couple of points but adds infrastructure for no user-visible gain at this scale.
