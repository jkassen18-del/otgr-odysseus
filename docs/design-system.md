# Odysseus interface system
**Version:** 1.0
**Product:** OTGR Odysseus
**Implementation:** inline CSS in `src/index.js` (the Worker serves the application shell directly).
Odysseus uses a single product interface system informed by two references in [ClaudeDesignSystems](https://github.com/sscargal/ClaudeDesignSystems):
- **Linear** — operational density, quiet hierarchy, compact navigation, issue-oriented lists, restrained accent use and keyboard-first interaction.
- **Vercel** — near-black canvas, high-contrast typography, precise spacing, technical metadata, crisp borders and immediate interaction feedback.
These are design references, not separate themes or a brand reproduction. Odysseus remains an OTGR product. The interface should feel like a focused service-operations workspace rather than a marketing dashboard.
## Visual principles
1. **Dark by default.** Use near-black page and navigation surfaces, with small tonal differences between the canvas, panels and raised controls.
2. **Information before decoration.** Use compact rows, useful labels and aligned metadata. Avoid hero sections, decorative gradients, coloured icon sets and unnecessary cards.
3. **One restrained product accent.** Indigo is reserved for selected navigation, focus and active controls. Status colours communicate state only.
4. **Typography has a job.** Use a system sans stack for interface text and a monospace stack for ticket identifiers, numeric values and technical metadata. Do not load external fonts.
5. **Borders define structure.** Prefer one-pixel separators and subtle surface changes over shadows.
6. **Fast, quiet motion.** Short transitions only; respect `prefers-reduced-motion`.
7. **Responsive by default.** Keep the primary action and ticket workflow usable on narrow screens. Tables may scroll horizontally where the data requires it.
8. **Accessible state.** Use native controls, visible focus, explicit labels, text alongside status colour, live status messages and semantic table headers.
## Core tokens
| Token | Value | Use |
|---|---|---|
| Canvas | `#09090A` | Application background |
| Sidebar | `#0D0D0F` | Navigation surface |
| Surface | `#111113` | Main data panels |
| Raised surface | `#17171A` | Inputs and raised controls |
| Hover surface | `#1D1D21` | Interactive row hover |
| Border | `#252529` | Default separators |
| Strong border | `#34343A` | Control outlines |
| Primary text | `#F4F4F5` | Main content |
| Secondary text | `#A1A1AA` | Supporting labels |
| Tertiary text | `#71717A` | Metadata |
| Accent | `#7779DF` | Active/focus state |
| Success | `#45BD8A` | Resolved/closed |
| Warning | `#D9A441` | Waiting |
| Error | `#E16B70` | Urgent/high priority |
| Info | `#6CA6DF` | Open |
Spacing follows a 4px rhythm. Controls use compact 32–36px heights; small surfaces use 6–8px corner radii. Motion is generally 100–160ms with a standard ease curve.
## Component rules
- **Application shell:** fixed-width desktop navigation, slim top bar, constrained content column and a compact mobile navigation row.
- **Navigation:** text labels with monochrome glyphs; selected state is a neutral surface with a subtle accent.
- **Metrics:** one bordered strip with dividers, not a grid of oversized promotional cards.
- **Ticket list:** dense table with ticket title/number, textual status, priority and last-updated date. Hover is a subtle row surface change.
- **Filters:** compact segmented text controls with counts; search filters the loaded ticket set.
- **Dialogs:** restrained overlay, visible field labels, explicit validation feedback, Escape and backdrop dismissal, focus returned to the opener.
- **Buttons:** white primary action, neutral secondary action and quiet tertiary action. No gradient fills.
- **Empty/error/loading states:** explain what happened and what the user can do next; never leave a blank panel.
## Implementation constraints
- Keep the interface independent of hosting, database, identity and email vendors. Preserve API contracts while infrastructure adapters are introduced.
- Keep the app shell dependency-free and compatible with the Fetch API runtimes supported by the product.
- Do not introduce remote fonts, icon CDNs, a frontend framework or a build pipeline for visual changes.
- Do not represent unimplemented navigation destinations as working features.
- Ticket metrics and filters currently reflect the latest 50 tickets returned by the existing API. They are not tenant-wide aggregate analytics.
- Ticket detail is opened from the ticket table and includes status/priority updates, workspace-member assignment, conversation comments, internal notes and activity history. Viewers remain read-only and cannot see internal notes.
## Reference material
The Linear and Vercel design-system examples are maintained by Steve Scargall in [sscargal/ClaudeDesignSystems](https://github.com/sscargal/ClaudeDesignSystems). This document records the subset adopted for Odysseus and the product-specific adaptations above. Refer to the source repository for its complete component catalogues, token files and generation prompts.