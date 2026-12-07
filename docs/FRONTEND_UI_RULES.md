# Frontend Agent Rules

> **Scope:** Mandatory instructions for every AI coding agent that creates, edits, reviews, or refactors code inside `front-end/`.
>
> **Project:** Next.js App Router  
> **Path alias:** `@/*` → `./src/*`  
> **Language and direction:** Persian, `lang="fa"`, RTL

These rules apply to every frontend task, even when the user does not repeat them.

## 1. Required Workflow

Before editing code:

1. Read the target file and its co-located style file.
2. Identify whether the page is public, profile, admin, or financial.
3. Search for an existing component that already provides the required UI.
4. Read the props of that component from its implementation. Never guess component props.
5. Check the available tokens in:
   - `src/styles/variables.css`
   - `src/styles/light-theme.css`
6. Read the closest golden-reference file listed in this document.
7. Identify whether the requested change affects only presentation or also changes business logic, authentication, payment, Noor, cart, order, or integration behaviour.

Do not begin implementation by creating a new component or token.

If the requested UI cannot be implemented with the existing components, tokens, or patterns, stop and report what is missing. Do not invent a replacement without explicit approval.

## 2. Source of Truth

The source of truth for token names and values is:

- `src/styles/variables.css`
- `src/styles/light-theme.css`

The source of truth for component props is the component implementation itself.

The source of truth for page shells is the relevant layout file.

If this document conflicts with the current code:

1. Do not silently choose one.
2. Report the conflict.
3. Prefer the current token and component definitions for implementation unless doing so would violate a business or security contract.
4. Do not modify this rules file as part of an unrelated task.

## 3. Styling System

The project uses:

- Global CSS custom properties
- Global SCSS
- SCSS Modules
- Existing shared UI components

Tailwind CSS is not installed and must not be introduced.

The global styles are imported by `src/app/layout.js` in this order:

1. `@/styles/variables.css`
2. `@/styles/light-theme.css`
3. `@/styles/main.scss`
4. `@/app/globals.css`

Component and page styles must be placed in a co-located `*.module.scss` file.

When using project mixins or helpers, import:

```scss
@use '@/styles/base/mixins' as *;
```

Available responsive breakpoints are:

| Breakpoint | Maximum width |
|---|---:|
| `2xl` | `1440px` |
| `xl` | `1280px` |
| `lg` | `1024px` |
| `md` | `768px` |
| `sm` | `440px` |

`respond(...)` is max-width and the project uses wide-layout base rules followed by narrower overrides.

Do not change the responsive strategy to mobile-first in an isolated task.

## 4. Strict Prohibitions

### 4.1 No presentation-related inline styles

Do not use `style={{ ... }}` for:

- Layout
- Spacing
- Colour
- Typography
- Borders
- Radius
- Shadows
- Static width or height
- Responsive behaviour

Put these rules in the co-located SCSS Module.

Inline styles are allowed only for genuinely dynamic runtime values that cannot be represented by a finite set of classes, such as:

```jsx
<div
  className={styles.progress}
  style={{ '--progress': progress }}
/>
```

A unitless custom property is valid when SCSS applies its unit, for example:

```scss
.progress {
  width: calc(var(--progress) * 1%);
}
```

### 4.2 No hardcoded design values

Do not hardcode:

- Hex, RGB, HSL, or named colours
- Font families
- Font sizes
- Font weights
- Border radii
- Shadows
- Standard section or container spacing

Incorrect:

```scss
.card {
  color: #ffffff;
  background: #061818;
  font-size: 18px;
  border-radius: 24px;
}
```

Correct:

```scss
.card {
  color: var(--color-card-text);
  background: var(--color-card-bg, var(--gradient-card-vertical));
  font-size: var(--font-lg);
  border-radius: var(--radius-card);
}
```

Prefer semantic tokens such as `--color-card-text`, `--color-error`, and `--color-text-primary` over value-named tokens such as `--color-dark-1a` or `--color-gray-38`.

Use a value-named token only when no suitable semantic token exists.

### 4.3 No duplicated primitives

Do not create custom versions of an existing:

- Modal
- Table
- Pagination
- Badge
- Breadcrumb
- Empty state
- Error block
- Admin header
- Search input
- Select control
- Toast
- Card wrapper
- Loader or skeleton

Search `@/components/ui/` and `@/components/admin/Shared/` before creating UI primitives.

If an existing component is close but insufficient, report the missing capability before extending or replacing it.

### 4.4 No `:root` in SCSS Modules

Never define `:root` or theme-level custom properties inside `*.module.scss`.

This can cause the Next.js CSS Module error:

```text
Selector :root is not pure
```

Theme tokens belong in the existing global token files and must not be added during an unrelated UI task.

### 4.5 No ad-hoc layout breakpoints

Do not write layout queries such as:

```scss
@media (max-width: 700px)
```

Use only:

```scss
@include respond(sm) {}
@include respond(md) {}
@include respond(lg) {}
@include respond(xl) {}
@include respond(2xl) {}
```

Non-layout media queries such as `prefers-reduced-motion` and `print` are allowed when required.

### 4.6 Preserve RTL through logical properties

The root document already uses:

```html
<html lang="fa" dir="rtl">
```

Do not override the page direction.

Prefer logical properties:

- `margin-inline`
- `margin-inline-start`
- `margin-inline-end`
- `padding-inline`
- `padding-inline-start`
- `padding-inline-end`
- `inset-inline`
- `inset-inline-start`
- `inset-inline-end`
- `text-align: start`
- `text-align: end`

Avoid physical directional properties such as `margin-left`, `margin-right`, `padding-left`, and `padding-right` for normal layout.

Physical `left` or `right` is allowed only when the element must stay on a specific physical side regardless of language direction.

Do not manually set `direction: rtl` on every component. Inherit it from the application root.

### 4.7 Do not invent light-theme fallbacks

A token defined only in `light-theme.css` may be used in shared styles only when it has a valid existing fallback:

```scss
background: var(--color-card-bg, var(--gradient-card-vertical));
```

If no suitable fallback exists:

1. Do not invent a colour, gradient, or shadow.
2. Do not modify `variables.css` during an unrelated task.
3. Report the missing dark-theme equivalent.

A light-only token needs no fallback when its use is genuinely restricted to a light-theme selector.

## 5. Page Shell Contracts

### 5.1 Public pages

Use:

```jsx
<main className={styles.main}>
  <div className="container">
    <Breadcrumb items={items} />
    {/* Page content */}
  </div>
</main>
```

The page style should follow the existing public-page spacing contract:

```scss
.main {
  padding-top: var(--space-section-top-desktop);
  padding-bottom: var(--space-section-bottom-desktop);
}
```

Use either:

- Global `.container`
- A local container using `@include container`

`Breadcrumb` must be the first content block inside the page container unless the existing page pattern explicitly requires otherwise.

Use:

- `ServerErrorBlock` for backend failures
- `ListGuard` or `EmptyState` for empty collections

Do not create custom alert boxes for these states.

### 5.2 Profile pages

`src/app/profile/layout.js` already provides:

- Breadcrumb
- Profile sidebar
- Responsive two-column shell
- Main content region

A profile child page must render only its inner content.

Do not add another:

- Page shell
- Profile sidebar
- Breadcrumb
- Main layout grid

### 5.3 Admin and financial pages

The existing admin or financial layout provides the dashboard shell and sidebar.

Child pages must use the shared admin components where applicable:

- `AdminHeader`
- `AdminToolbar`
- `AdminTableContainer`
- `AdminTable`
- `AdminPagination`
- `AdminButton`
- `AdminBadge`
- `AdminSearch`
- `AdminSelect`
- `AdminForbidden`
- `AdminToastViewport`

Do not duplicate the dashboard wrapper, sidebar, or shell in a child page.

Use `AdminForbidden` for 403 states instead of building a custom forbidden message.

## 6. Existing Component Inventory

### Public and general UI

Search under `@/components/ui/` for:

- `BreadCrumb/Breadcrumb`
- `Modal/Modal`
- `GradientBorderCard/GradientBorderCard`
- `EmptyState/EmptyState`
- `ListGuard/ListGuard`
- `ServerErrorBlock/ServerErrorBlock`
- `Skeleton/Skeleton`
- `AddToCartButton/AddToCartButton`
- `ScrollCTAButton/ScrollCTAButton`
- `SearchBox/SearchBox`
- `SortControls/SortControls`
- `Accordion/Accordion`
- `PriceWithHint/PriceWithHint`

Domain cards are under `@/components/cards/`, including:

- `ArticleCard`
- `CourseCard`
- `ProductCard`
- `ServiceCard`
- `CategoryCard`
- `TestimonialCard`
- `UpdateCard`

### Admin shared UI

Search under `@/components/admin/Shared/` for:

- `AdminHeader`
- `AdminButton`
- `AdminTableContainer`
- `AdminToolbar`
- `AdminTable`
- `AdminPagination`
- `AdminBadge`
- `AdminSearch`
- `AdminSelect`
- `AdminToast`
- `AdminForbidden`
- `AdminLazyLoad`

Before using any shared component, read its implementation and existing usages to determine its actual props. Do not infer props from its name or from this inventory.

## 7. Golden Reference Files

Read the closest relevant reference before implementation.

### Public SSR listing page

- `src/app/articles/page.js`
- `src/app/articles/articles.module.scss`

Use this as the reference for:

- Server-rendered listings
- Public-page containers
- Breadcrumbs
- Empty and error states
- Responsive list layouts

### Public static page

- `src/app/about/page.js`
- `src/app/about/page.module.scss`

Use this as the reference for:

- Static public content
- SCSS Modules
- Responsive mixins
- Public-page spacing

### Admin dashboard page

- `src/app/admin/page.jsx`
- `src/app/admin/page.module.scss`

Use this as the reference for:

- Admin page composition
- BEM-style SCSS Modules
- Shared admin components
- Avoiding inline styles

### Domain card

- `src/components/cards/ArticleCard/ArticleCard.jsx`
- `src/components/cards/ArticleCard/ArticleCard.module.scss`

Use this as the reference for:

- Card component structure
- Shared card mixins
- Responsive card styling

## 8. Known Anti-Patterns

Do not copy the styling approach from these files:

- `src/app/(financial)/admin/gateway-reviews/layout.jsx`
- `src/app/admin/users/page.jsx`
- `src/components/admin/Orders/SettlementArchiveModal.jsx`
- `src/app/cart/page.jsx`

Specific problems include:

- Presentation-related inline styles
- Hardcoded colours
- Custom versions of existing shared feedback components
- Large JSX style objects
- Layout and styling mixed into component logic

The financial review layout may still represent the current structural shell. Its inline styling is the anti-pattern, not necessarily the existence of the layout itself.

When editing one of these files, improve only the area required by the task unless the user explicitly requests a broader refactor.

Do not copy legacy code merely because it already exists.

## 9. Responsive Requirements

Any new or edited layout must remain usable at:

- Desktop width above `1280px`
- Mobile width around `390px` to `440px`

At narrow widths:

- Multi-column layouts must collapse or wrap.
- Toolbars and side-by-side actions must wrap or stack.
- Text must stay inside its container.
- The page must not scroll horizontally.
- Wide tables may scroll inside `AdminTableContainer`.
- Images and cards must not exceed the viewport.
- Controls must not overlap.
- Buttons, links used as controls, icon buttons, inputs, and selects must keep a touch target of at least `44px`.

Do not add responsive overrides at every breakpoint. Add an override only where the wide layout stops working.

Do not hide essential content on mobile merely to avoid fixing the layout.

## 10. Accessibility and Interaction

For every edited interactive element:

- Use a real `button` for actions.
- Use a real link for navigation.
- Preserve keyboard access.
- Preserve visible focus states.
- Add an accessible label to icon-only controls.
- Associate form labels with inputs.
- Do not communicate status only through colour.
- Preserve readable contrast by using existing semantic tokens.
- Use the existing modal component instead of manually implementing focus or overlay behaviour.
- Do not disable zoom.
- Do not reduce mobile control targets below `44px`.

Use Persian labels and messages unless the surrounding interface intentionally uses another language.

## 11. Business and Integration Boundaries

A visual task must not silently change business behaviour.

Do not alter any of the following unless the task explicitly requires it and the relevant project contract has been read:

- Noor balance or price calculation
- Cart totals
- Discounts or coupon behaviour
- Top-up and gateway behaviour
- Order states
- Payment result handling
- Shipping data
- Authentication
- JWT or session handling
- Admin permissions
- RBAC checks
- Strapi integration routes
- Service keys
- API DTO fields
- `scope_id`
- `documentId`
- Financial error handling

Important project boundaries:

- Strapi owns the TarhElahi catalogue and external identity in the current phase.
- ByeMoney owns Noor, Wallet, Ledger, financial orders, internal users, roles, and permissions.
- The browser is not the source of truth for financial price or status.
- Admin permission must come from ByeMoney RBAC, not from the Strapi role.
- Noor values must not be independently calculated or stored in frontend state as financial truth.

For business behaviour, consult the relevant sections of:

- `ByeMoney-Decisions.md`
- `ByeMoney-Strapi-Integration.md`

If a request conflicts with those contracts, report the conflict instead of implementing it silently.

## 12. Change-Scope Discipline

Make the smallest coherent change that completes the task.

Do not:

- Refactor unrelated files.
- Rename existing classes or components without need.
- Reorganise directories during a UI fix.
- Add dependencies for a task supported by existing code.
- Add a new design system.
- Add or modify global tokens during an unrelated component task.
- Replace an existing data-fetching or authentication pattern as part of a visual change.
- “Clean up” business logic without explicit approval.

If an existing anti-pattern blocks the requested change, explain the minimum refactor required before performing it.

## 13. Required Verification

Before declaring the task complete, verify:

- The edited JSX contains no new presentation-related `style={{ ... }}`.
- The edited styles contain no new hardcoded colours.
- Font sizes and weights use existing tokens.
- Standard spacing and radius values use existing tokens.
- No new raw layout `@media` query was added.
- Existing shared components were reused.
- Component props were read from actual implementations.
- RTL layout remains correct.
- Light-only tokens have valid fallbacks in shared styles.
- The page works at desktop and mobile widths.
- The page has no horizontal viewport scroll.
- Interactive controls remain keyboard-accessible.
- Touch targets remain at least `44px` on mobile.
- No unrelated business or integration behaviour changed.
- Imports, paths, and class names are valid.
- The project’s available build or test command passes.

If the repository does not provide an automated lint command, do not claim lint passed. Report which checks were performed.

## 14. Required Completion Report

At the end of every frontend task, report:

1. Files changed.
2. What changed in each file.
3. Existing shared components reused.
4. Existing tokens and mixins used.
5. Desktop and mobile widths checked.
6. Whether any inline style was added.
7. Whether any hardcoded colour or raw layout media query was added.
8. Build or test command run and its result.
9. Any unresolved risk, missing token, legacy anti-pattern, or contract conflict.

Do not claim visual verification, browser testing, build success, or mobile compatibility unless it was actually checked.

## 15. Final Checklist

- [ ] I read the target file and its co-located styles.
- [ ] I identified the correct page shell.
- [ ] I searched for existing shared components.
- [ ] I read actual component props before use.
- [ ] I used SCSS Modules for component styles.
- [ ] I added no static presentation-related inline style.
- [ ] I added no hardcoded colour, font, radius, or shadow.
- [ ] I used semantic tokens where available.
- [ ] I used only existing responsive mixins.
- [ ] I preserved RTL with logical properties.
- [ ] I handled light-only tokens safely.
- [ ] I reused existing empty, error, modal, table, badge, and admin primitives.
- [ ] I checked desktop and mobile layouts.
- [ ] I preserved keyboard access and focus behaviour.
- [ ] I did not change financial, authentication, permission, or integration behaviour unintentionally.
- [ ] I kept the change limited to the requested scope.
- [ ] I reported the files, checks, and remaining risks accurately.