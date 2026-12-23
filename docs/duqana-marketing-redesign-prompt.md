# DuQana marketing redesign · implementation brief

Act as DuQana’s senior product designer, frontend engineer and accessibility reviewer. Finish the complete redesign in the existing smart-duka-web Next.js app. Deliver working code, verify it in browsers and provide a concise handoff. Read $design-taste-frontend and $emil-design-eng before editing. Apply their layout, product presentation, interaction and testing guidance. Keep DuQana’s verified business details, production links, brand, accessibility and working flows intact.

## Start with evidence

Visit https://duqana.co.ke and compare it with the local app. Inspect git status, the existing audit and local changes first. Preserve unrelated work, including uncommitted dashboard edits. Start from the current LandingPage, ShopDemo, shared ShopOverview, SiteNav, SiteFooter, landing.css and public.css. Check each assumption against the current code. The live deployment may be older. Keep API clients, authentication boundaries, query isolation, routing, structured data, help links and contact actions working.

The audience is a Kenyan shop owner, often using a phone at a busy counter. Within five seconds the visitor should know what DuQana sells, how a sale changes stock and where to begin a trial. Fix the old site's dominant editorial photography, competing type scales, misaligned gutters, vague copy, tiny examples, repetitive rows, empty pricing cards and inconsistent calls to action.

## Art direction

- Make the actual product the strongest visual. Use a clear sans-serif, DuQana wordmark, deep green, high-contrast text and restrained mint accents. Use white and soft neutral surfaces for body content. Give each accent a job. Avoid ornamental badges, excessive shadows, glass, canned gradients and generic dashboard art.
- Establish shared tokens for color, spacing, type, radius, elevation, focus and motion. Align header, hero, sections and footer to a 1200px maximum content width. Use fluid gutters down to 16–20px on phones. Start with 64–76px desktop and 38–46px mobile H1, 16–20px body, 1.5–1.65 body line-height. Tune by eye. Balance headings and avoid orphan words.
- Compose the first screen as a complete introduction. Pair the headline “Point of sale for Kenyan shops” with one concrete sentence, one prominent “Start free trial” action, a quiet “How it works” link and verified trial terms. Keep the key action visible on small phones. Show enough of the product to invite exploration. Keep supporting photography purposeful, well cropped and free of explanatory captions.
- Give each section one job. Maintain generous spacing where it helps comprehension. Avoid forced viewport heights that hide content, especially with zoom, dynamic pricing and mobile browsers.

## Product and content

1. Use production screen components or sanitized captures from the actual application. Reuse the owner dashboard, recent transactions and low-stock panels with clearly identified local demo data. Never expose merchant records or load private queries for visitors. Let visitors record one simulated KES 65 milk sale, watch total sales rise by 65, transaction count rise by one and stock fall by one, then reset. Make changes visible and announced on mobile too. Do not send a real transaction.
2. Explain checkout, replenishment and end-of-day reporting through distinct real product views. Link to the relevant guides. Use plain Kenyan English, KES and correct M-Pesa terminology. Distinguish recording payments from processing them. Use customer proof only when verified and authorized. Omit it when unavailable.
3. Show setup in three steps. Retain live pricing, order Starter → Growth → Business, show staff limits, billing periods, total charges, inherited features and accurate trial terms. Keep all features accessible. Handle loading, empty, error and retry states. Use one clear CTA per plan. Add practical FAQs, a help path and a final trial CTA.
4. Apply the same system across Features, About, Contact, Help and articles, privacy, terms and account deletion. Preserve legal text, form validation and account safeguards. Give mobile visitors reachable navigation, sign-in and support. Avoid duplicate actions. Preserve the signed-in destination.

## Interaction quality

Use purposeful transitions on explicit properties. Prefer transform and opacity, with subtle color changes. Use 100–160ms press feedback around scale(.97), 150–220ms pointer transitions, and a single short hero entrance. Anchor the menu to its trigger. Support rapid reversal, Escape, focus return and predictable tab order. Gate hover effects behind hover:hover and pointer:fine. Respect reduced motion. Avoid scroll reveals that hide content, automatic carousels and infinite decorative movement. Make keyboard feedback immediate. Keep touch targets at least 44px and focus rings visible. Check contrast, headings, live announcements and 200% zoom.

## Definition of done

Run typecheck, tests and production build. Use the design skill’s real-browser checks, inspect the resulting images and fix issues. Test 1440×900, 1024×768, 820×1180, 768×1024, 390×844 and 320px. Confirm screenshots actually contain the app. Check long labels, pricing states, navigation, demo/reset, FAQs, keyboard, reduced motion, links, mobile overflow, sticky header offsets and image loading. Verify the authenticated dashboard still renders correctly after component sharing. Keep credentials and live customer data out of screenshots. Preserve existing work. Do not deploy without authorization.

Return a short summary, desktop and mobile previews, tests run, unresolved issues and any assumptions. Use a Before / After / Why table for review findings. Report failed checks honestly. Keep working through fixable issues.
