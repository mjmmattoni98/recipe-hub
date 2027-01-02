# Recipe Hub

Recipe Hub is a modern recipe management application built with the [T3 Stack](https://create.t3.gg/). It allows users to organize their favorite recipes, track what they've cooked, and even link video tutorials from various platforms.

## 🚀 Tech Stack

- **Framework:** [Next.js](https://nextjs.org)
- **Language:** [TypeScript](https://www.typescriptlang.org)
- **Styling:** [Tailwind CSS](https://tailwindcss.com)
- **Database:** [PostgreSQL](https://www.postgresql.org)
- **ORM:** [Prisma](https://www.prisma.io)
- **API:** [tRPC](https://trpc.io)
- **Package Manager:** [pnpm](https://pnpm.io)
- **Formatter, Linter, and Test Runner:** [Bun](https://bun.com) (installed by pnpm)

## ✨ Features

- **Recipe Management:** Create, read, update, and delete recipes.
- **Detailed Tracking:**
  - Track ingredients, cooking instructions, and preparation times.
  - Categorize by cuisine and difficulty (Easy, Medium, Hard).
  - Add tags for better organization.
- **Progress Tracking:** Mark recipes as "Cooked" to keep track of your culinary adventures.
- **Household pantry:** Each family shares a pantry with quantities, storage place (pantry, fridge, freezer), and expiry dates. It shows what is about to expire and what ran out. A photo of a receipt can fill it in: a free OpenRouter model lists the food and the user reviews it before saving. The list can be copied as text or downloaded as CSV, and a free model can suggest recipes with what is in stock, starting with what expires first.
- **Video Integration:** Link video tutorials directly to recipes from platforms like:
  - YouTube
  - Instagram
  - TikTok
- **Link import:** Signed-in users can paste a YouTube, TikTok, or Instagram link. The public caption or description fills the recipe form. Instagram often hides that text, so the caption can be pasted instead.

## 🛠️ Getting Started

### Prerequisites

- Node.js (Latest LTS recommended)
- pnpm (`npm install -g pnpm`)
- PostgreSQL database (local or cloud-hosted like Supabase/Neon)

### Installation

1. **Clone the repository:**

   ```bash
   git clone <repository-url>
   cd recipe-hub
   ```

2. **Install dependencies:**

   ```bash
   pnpm install
   ```

3. **Set up environment variables:**
   Create a `.env` file in the root directory based on `.env.example`:

   ```bash
   cp .env.example .env
   ```

   Update these required variables in `.env`:
   - `DATABASE_URL`
   - `BETTER_AUTH_SECRET`
   - `BETTER_AUTH_URL` (for local development, use `http://localhost:3000`)
   - `OPENROUTER_API_KEY` (optional; signed-in AI drafting, recipe questions and receipt scanning)

### Database Setup

1. **Apply migrations and generate the Prisma Client:**

   ```bash
   pnpm db:migrate
   pnpm db:generate
   ```

   `pnpm db:migrate` (`prisma migrate deploy`) applies every migration in `prisma/migrations/` in order, so a fresh database ends up with the full schema. Avoid `pnpm db:push` outside of quick local experiments — it writes schema changes straight to the database without a migration file, so the history in `prisma/migrations/` (and every other environment relying on it) silently falls out of sync.

2. **Change the schema later:** edit `prisma/schema.prisma`, then create a migration:

   ```bash
   pnpm exec prisma migrate dev --name describe_the_change
   ```

   This also applies the migration to the database in `DATABASE_URL`, and can offer to reset it. Only run it with `DATABASE_URL` pointing at a local database, never at a hosted one.

### Creating Users

Recipe Hub is invite-only — public sign-up is disabled. Create accounts with the admin script:

```bash
pnpm exec bun scripts/create-user.ts "Full Name" "email@example.com" "password"
```

### Running the Application

Start the development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser to see the app.

## 📜 Scripts

- `pnpm dev` - Start the development server.
- `pnpm build` - Build the application for production.
- `pnpm start` - Start the production server.
- `pnpm lint` - Run `bun lint` to check for code quality issues. `pnpm lint:fix` applies the safe fixes.
- `pnpm typecheck` - Run TypeScript type checking.
- `pnpm test` - Run the unit tests, and the database tests too when `DATABASE_URL` is set in the shell. The one in `.env` is ignored on purpose.
- `pnpm test:local` - Run every test against a throwaway PostgreSQL in Docker. Needs no database or environment variables.
- `pnpm fmt` / `pnpm fmt:check` - Format the code with `bun fmt` / check that it is formatted.
- `pnpm db:migrate` - Apply the existing migrations to the database.
- `pnpm db:generate` - Regenerate the Prisma Client from the schema. It doesn't touch the database, and `pnpm install` and `pnpm build` already do it.
- `pnpm db:seed` - Fill an empty database with sample recipes. Their photos must already be in Vercel Blob. Add `--reset` to delete the existing recipes first.
- `pnpm db:studio` - Open Prisma Studio to view/edit database records.

## 📂 Project Structure

- `src/` - Application source code.
- `prisma/` - Database schema and configurations.
- `public/` - Static assets.
