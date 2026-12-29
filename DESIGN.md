# Archeo design language

Adapted from the [Miro DESIGN.md reference](https://designmd.me/s/miro-sov3x) supplied for this redesign. The source was read on October 28, 2026.

## Palette

Every colour is a token in `src/styles/globals.css`. Dark mode changes the values and nothing else. The map and its SVG export share `src/lib/graph/palette.ts`.

| Role | Light value | Use |
| --- | --- | --- |
| Canvas | `#FBFAF7` | Page and map backgrounds |
| Surface | `#FFFFFF` | Header, side panels, fields |
| Ink | `#1C1C1E` | Headings and body text |
| Primary | `#0000EE` | The main action, links, selection and focus |
| Accent | `#FDE050` | Brand mark and headline highlight |
| Muted | `#555A6A` | Labels and supporting text |
| Border | `#DDDCD5` | Panel boundaries |
| Control border | `#8F8D86` | Fields and secondary buttons |
| Warning, negative | `#785A04`, `#A32731` | Incomplete results and errors |

On the map, lavender is a folder, green a file, yellow a package and orange an unresolved import. Each also has its own icon and a written label. Blue only ever means selected.

## Typography

Space Grotesk is for the home headline and the wordmark. Inter is for everything else. JetBrains Mono is only for code, file paths in tables and commit IDs. The bundled files register the families as `Inter Variable`, `Space Grotesk Variable` and `JetBrains Mono Variable`, so stylesheets must use those names.

There are five interface sizes: 12, 13, 14, 16 and 20px. The home headline is the only larger one. Fields on phones use 16px so the page does not zoom. Columns of numbers use tabular figures.

## Shape and spacing

Use 4, 8, 12, 16, 24, 32, 48 and 64px. Controls are 40px high in forms and 32px in the workspace. Radius is 8px, or 6px for rows inside a panel. Separate areas with space or one line. Do not add cards, shadows, gradients or coloured side borders.

## Writing

- Use one name for each thing: repository, branch, commit, folder, file, package, unresolved import, change impact.
- Say it once on a page. Leave out anything a person can work without.
- Write messages for someone who has not read the code. Say what happened and what to do next.
- Badges mark exceptions, such as a simulated assessment.

## Layout

The home page has one job: enter a repository. The example map beside the form is drawn by the same layout and SVG code as the real one, from this repository's own folders. It is hidden on phones, where its labels would be too small.

The workspace has two views. **Map** shows files, the import map and details side by side. **Change impact** compares two versions. The map opens at a readable size, with importers on the left. On small screens the panels stack and the file list starts closed.

The repository, branch, view, filters, selection and comparison are in the URL, so a refresh or a shared link restores them. Access tokens never are.

Lists show the first items and a "Show all" button with the total. Loading keeps the workspace frame in place. Keep visible focus, native labels, keyboard access to the map and file list, reduced motion and at least 4.5:1 text contrast.

## Color modes

The header button switches between light and dark on every page. A first visit follows the device. An explicit choice is saved and shared between tabs, and is applied before the app loads.
